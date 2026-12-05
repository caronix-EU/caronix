import { unzipSync } from "fflate";
import sharp from "sharp";
import { requireAdmin } from "@/lib/server/requireAdmin";
import { supabaseAdmin, B2B_BUCKET } from "@/lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

const NO_STORE = { "Cache-Control": "no-store" };
const MAX_PHOTOS = 40; // bescherming voor opslag (gratis Supabase-plan: 1 GB)
const MAX_ZIP_BYTES = 400 * 1024 * 1024;
const IMG = /\.(jpe?g|png|webp)$/i;
const UNSUPPORTED = /\.(heic|heif|avif|tiff?|bmp)$/i;

function dropboxZipUrl(raw: string): URL {
  const u = new URL(raw);
  const ok = u.hostname === "dropbox.com" || u.hostname.endsWith(".dropbox.com");
  if (u.protocol !== "https:" || !ok) throw new Error("Alleen https-links van dropbox.com zijn toegestaan.");
  u.searchParams.set("dl", "1");
  return u;
}

async function setStatus(carId: string, status: "done" | "error", error: string | null) {
  await supabaseAdmin().from("b2b_cars").update({ photos_status: status, photos_error: error }).eq("id", carId);
}

/** Haalt de foto's van één auto op uit de Dropbox-map, verkleint ze en slaat ze op in eigen opslag. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(req);
  if (auth instanceof Response) return auth;
  const { id } = await params;
  const sb = supabaseAdmin();

  const { data: car } = await sb.from("b2b_cars").select("id, nr, dropbox_url, offer_id").eq("id", id).maybeSingle();
  if (!car) return Response.json({ error: "Auto niet gevonden." }, { status: 404, headers: NO_STORE });
  const { data: offer } = await sb.from("b2b_offers").select("code").eq("id", car.offer_id).single();
  if (!offer) return Response.json({ error: "Aanbod niet gevonden." }, { status: 404, headers: NO_STORE });

  try {
    if (!car.dropbox_url) throw new Error("Geen Dropbox-link bij deze auto.");

    // 1. Zip downloaden
    const res = await fetch(dropboxZipUrl(car.dropbox_url), {
      redirect: "follow",
      headers: { "User-Agent": "Mozilla/5.0 (compatible; CaronixBot/1.0)" },
    });
    if (!res.ok) throw new Error(`Dropbox antwoordde met status ${res.status}.`);
    const len = Number(res.headers.get("content-length") ?? 0);
    if (len > MAX_ZIP_BYTES) throw new Error("Dropbox-map is te groot (meer dan 400 MB).");
    const zip = new Uint8Array(await res.arrayBuffer());
    if (zip.length < 4 || zip[0] !== 0x50 || zip[1] !== 0x4b) {
      throw new Error("Dropbox gaf geen zip terug (link verlopen of tijdelijk geblokkeerd). Probeer het later opnieuw.");
    }

    // 2. Uitpakken: alleen ondersteunde afbeeldingen
    let unsupported = 0;
    const files = unzipSync(zip, {
      filter: (f) => {
        const name = f.name.split("/").pop() ?? "";
        if (f.name.startsWith("__MACOSX") || name.startsWith("._")) return false;
        if (UNSUPPORTED.test(name)) unsupported += 1;
        return IMG.test(name);
      },
    });
    const names = Object.keys(files)
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }))
      .slice(0, MAX_PHOTOS);
    if (names.length === 0) throw new Error("Geen bruikbare foto's in de Dropbox-map (alleen jpg, png, webp).");

    // 3. Oude foto's van deze auto opruimen (opnieuw ophalen kan dus veilig)
    const { data: old } = await sb.from("b2b_photos").select("storage_path").eq("car_id", id);
    if (old?.length) {
      await sb.storage.from(B2B_BUCKET).remove(old.map((o) => o.storage_path));
      await sb.from("b2b_photos").delete().eq("car_id", id);
    }

    // 4. Verkleinen (max 1600 px breed, jpg) en uploaden, 4 tegelijk
    const rows: { car_id: string; storage_path: string; sort_order: number }[] = [];
    for (let i = 0; i < names.length; i += 4) {
      const batch = names.slice(i, i + 4);
      const done = await Promise.all(
        batch.map(async (name, j) => {
          const idx = i + j;
          const jpg = await sharp(files[name]).rotate().resize({ width: 1600, withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
          const path = `offers/${offer.code}/${car.nr}/${String(idx + 1).padStart(2, "0")}.jpg`;
          const { error } = await sb.storage.from(B2B_BUCKET).upload(path, jpg, { contentType: "image/jpeg", upsert: true });
          if (error) throw new Error(`Upload mislukt: ${error.message}`);
          return { car_id: id, storage_path: path, sort_order: idx };
        }),
      );
      rows.push(...done);
    }
    const { error: insErr } = await sb.from("b2b_photos").insert(rows);
    if (insErr) throw new Error(insErr.message);

    await setStatus(id, "done", unsupported ? `${unsupported} foto('s) in HEIC/ander formaat overgeslagen` : null);
    return Response.json({ count: rows.length, unsupported }, { headers: NO_STORE });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Foto's ophalen mislukt.";
    await setStatus(id, "error", msg.slice(0, 300));
    return Response.json({ error: msg }, { status: 502, headers: NO_STORE });
  }
}
