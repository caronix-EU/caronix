import { requireAdmin } from "@/lib/server/requireAdmin";
import { supabaseAdmin, B2B_BUCKET } from "@/lib/server/supabaseAdmin";
import { mapBody, mapColor, mapFuel, mapTransmission, mapUitvoering } from "@/lib/server/adoptMapping";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

const NO_STORE = { "Cache-Control": "no-store" };
const VEHICLE_BUCKET = "vehicle-photos";

/** Zet een auto uit het Deense B2B-aanbod (gegevens + foto's) als nieuwe auto in de eigen voorraad. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(req);
  if (auth instanceof Response) return auth;
  const { id } = await params;
  const sb = supabaseAdmin();
  const uploaded: string[] = [];

  try {
    const { data: car } = await sb.from("b2b_cars").select("*").eq("id", id).maybeSingle();
    if (!car) return Response.json({ error: "Auto niet gevonden." }, { status: 404, headers: NO_STORE });
    if (car.vehicle_id) {
      return Response.json({ error: "Deze auto staat al in je voorraad.", vehicleId: car.vehicle_id }, { status: 409, headers: NO_STORE });
    }

    // 1. Foto's kopiëren naar de openbare voorraadmap (4 tegelijk)
    const { data: photos } = await sb.from("b2b_photos").select("storage_path").eq("car_id", id).order("sort_order");
    const sources = (photos ?? []).map((p) => p.storage_path as string);
    const urls: string[] = new Array(sources.length);
    for (let i = 0; i < sources.length; i += 4) {
      await Promise.all(
        sources.slice(i, i + 4).map(async (src, j) => {
          const idx = i + j;
          const { data: blob, error } = await sb.storage.from(B2B_BUCKET).download(src);
          if (error || !blob) throw new Error(`Foto ${idx + 1} kopiëren mislukt.`);
          const name = `${Date.now()}-${Math.random().toString(36).slice(2)}-${String(idx + 1).padStart(2, "0")}.jpg`;
          const { error: upErr } = await sb.storage.from(VEHICLE_BUCKET).upload(name, blob, { contentType: "image/jpeg" });
          if (upErr) throw new Error(`Foto ${idx + 1} uploaden mislukt: ${upErr.message}`);
          uploaded.push(name);
          urls[idx] = sb.storage.from(VEHICLE_BUCKET).getPublicUrl(name).data.publicUrl;
        }),
      );
    }

    // 2. Voertuig aanmaken
    const { data: vehicle, error: insErr } = await sb
      .from("vehicles")
      .insert({
        brand: car.merk,
        model: car.model,
        uitvoering: mapUitvoering(car.variant),
        price: car.price,
        km: car.km,
        fuel: mapFuel(car.fuel),
        color: mapColor(car.color),
        transmission: mapTransmission(car.variant),
        country: "Denemarken",
        body_type: mapBody(car.body_type),
        registration: car.first_reg,
        co2: car.co2,
        vin: car.vin,
        photo_urls: urls,
      })
      .select("id")
      .single();
    if (insErr || !vehicle) throw new Error(insErr?.message ?? "Voertuig aanmaken mislukt.");

    // 3. Koppelen, zodat dezelfde auto niet dubbel wordt overgenomen
    await sb.from("b2b_cars").update({ vehicle_id: vehicle.id }).eq("id", id);
    return Response.json({ vehicleId: vehicle.id, photos: urls.length }, { status: 201, headers: NO_STORE });
  } catch (e) {
    if (uploaded.length) await sb.storage.from(VEHICLE_BUCKET).remove(uploaded); // niets half achterlaten
    return Response.json({ error: e instanceof Error ? e.message : "Overnemen mislukt." }, { status: 500, headers: NO_STORE });
  }
}
