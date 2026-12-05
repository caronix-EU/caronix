import { requireAdmin } from "@/lib/server/requireAdmin";
import { supabaseAdmin } from "@/lib/server/supabaseAdmin";
import { offerDateFromFilename, parseOfferExcel } from "@/lib/server/offerParser";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if (auth instanceof Response) return auth;
  const sb = supabaseAdmin();

  const { data: offers, error } = await sb.from("b2b_offers").select("*").order("created_at", { ascending: false });
  if (error) return Response.json({ error: error.message }, { status: 500, headers: NO_STORE });
  const { data: cars } = await sb.from("b2b_cars").select("offer_id, photos_status");

  const stats = new Map<string, { cars: number; done: number }>();
  for (const c of cars ?? []) {
    const s = stats.get(c.offer_id) ?? { cars: 0, done: 0 };
    s.cars += 1;
    if (c.photos_status === "done") s.done += 1;
    stats.set(c.offer_id, s);
  }
  return Response.json(
    (offers ?? []).map((o) => ({ ...o, cars: stats.get(o.id)?.cars ?? 0, photos_done: stats.get(o.id)?.done ?? 0 })),
    { headers: NO_STORE },
  );
}

export async function POST(req: Request) {
  const auth = await requireAdmin(req);
  if (auth instanceof Response) return auth;

  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return Response.json({ error: "Geen bestand ontvangen." }, { status: 400 });
    if (file.size > 10 * 1024 * 1024) return Response.json({ error: "Bestand is te groot (max 10 MB)." }, { status: 400 });
    if (!/\.xlsx$/i.test(file.name)) return Response.json({ error: "Alleen .xlsx-bestanden." }, { status: 400 });

    const cars = await parseOfferExcel(await file.arrayBuffer());
    const sb = supabaseAdmin();
    const { data: offer, error } = await sb
      .from("b2b_offers")
      .insert({ title: "Auto's uit Denemarken", offer_date: offerDateFromFilename(file.name), source_file: file.name })
      .select("*")
      .single();
    if (error || !offer) throw new Error(error?.message ?? "Aanbod aanmaken mislukt.");

    const { error: e2 } = await sb.from("b2b_cars").insert(cars.map((c) => ({ ...c, offer_id: offer.id })));
    if (e2) {
      await sb.from("b2b_offers").delete().eq("id", offer.id);
      throw new Error(e2.message);
    }
    return Response.json({ ...offer, cars: cars.length, photos_done: 0 }, { status: 201, headers: NO_STORE });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Importeren mislukt." }, { status: 400, headers: NO_STORE });
  }
}
