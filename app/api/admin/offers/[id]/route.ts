import { requireAdmin } from "@/lib/server/requireAdmin";
import { supabaseAdmin } from "@/lib/server/supabaseAdmin";
import { deleteOfferPdfs, deleteOfferPhotos } from "@/lib/server/offerFiles";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const NO_STORE = { "Cache-Control": "no-store" };
type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const auth = await requireAdmin(req);
  if (auth instanceof Response) return auth;
  const { id } = await params;
  const sb = supabaseAdmin();

  const { data: offer } = await sb.from("b2b_offers").select("*").eq("id", id).maybeSingle();
  if (!offer) return Response.json({ error: "Aanbod niet gevonden." }, { status: 404, headers: NO_STORE });
  const { data: cars } = await sb.from("b2b_cars").select("*").eq("offer_id", id).order("nr");
  const ids = (cars ?? []).map((c) => c.id);
  const counts = new Map<string, number>();
  if (ids.length) {
    // Supabase geeft max. 1000 rijen per opvraag: daarom in delen ophalen.
    for (let from = 0; ; from += 1000) {
      const { data: photos, error } = await sb.from("b2b_photos").select("car_id").in("car_id", ids).order("id").range(from, from + 999);
      if (error) return Response.json({ error: error.message }, { status: 500, headers: NO_STORE });
      for (const p of photos ?? []) counts.set(p.car_id, (counts.get(p.car_id) ?? 0) + 1);
      if (!photos || photos.length < 1000) break;
    }
  }
  return Response.json(
    { offer, cars: (cars ?? []).map((c) => ({ ...c, photo_count: counts.get(c.id) ?? 0 })) },
    { headers: NO_STORE },
  );
}

/** Verwijdert het hele aanbod: foto's, PDF en gegevens. */
export async function DELETE(req: Request, { params }: Ctx) {
  const auth = await requireAdmin(req);
  if (auth instanceof Response) return auth;
  const { id } = await params;
  const sb = supabaseAdmin();
  try {
    const { data: offer } = await sb.from("b2b_offers").select("code").eq("id", id).maybeSingle();
    if (!offer) return Response.json({ error: "Aanbod niet gevonden." }, { status: 404, headers: NO_STORE });
    await deleteOfferPhotos(id);
    await deleteOfferPdfs(offer.code);
    const { error } = await sb.from("b2b_offers").delete().eq("id", id);
    if (error) throw new Error(error.message);
    return Response.json({ ok: true }, { headers: NO_STORE });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Verwijderen mislukt." }, { status: 500, headers: NO_STORE });
  }
}
