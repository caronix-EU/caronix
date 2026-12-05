import { supabaseAdmin, B2B_BUCKET } from "./supabaseAdmin";

async function removePaths(paths: string[]) {
  const sb = supabaseAdmin();
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await sb.storage.from(B2B_BUCKET).remove(paths.slice(i, i + 100));
    if (error) throw new Error(`Verwijderen uit opslag mislukt: ${error.message}`);
  }
}

/** Verwijdert alle foto's (opslag + databaserijen) van één aanbod en zet auto's terug op 'pending'. */
export async function deleteOfferPhotos(offerId: string) {
  const sb = supabaseAdmin();
  const { data: cars, error } = await sb.from("b2b_cars").select("id").eq("offer_id", offerId);
  if (error) throw new Error(error.message);
  const ids = (cars ?? []).map((c) => c.id as string);
  if (ids.length === 0) return 0;
  // Supabase geeft max. 1000 rijen per opvraag: daarom in delen ophalen.
  const paths: string[] = [];
  for (let from = 0; ; from += 1000) {
    const { data: photos, error: e2 } = await sb
      .from("b2b_photos").select("storage_path").in("car_id", ids).order("id").range(from, from + 999);
    if (e2) throw new Error(e2.message);
    paths.push(...(photos ?? []).map((p) => p.storage_path as string));
    if (!photos || photos.length < 1000) break;
  }
  await removePaths(paths);
  const { error: e3 } = await sb.from("b2b_photos").delete().in("car_id", ids);
  if (e3) throw new Error(e3.message);
  await sb.from("b2b_cars").update({ photos_status: "pending", photos_error: null }).in("id", ids);
  return paths.length;
}

/** Verwijdert de gegenereerde PDF('s) van een aanbod. */
export async function deleteOfferPdfs(code: string) {
  const sb = supabaseAdmin();
  const { data } = await sb.storage.from(B2B_BUCKET).list(`pdfs/${code}`);
  const paths = (data ?? []).map((f) => `pdfs/${code}/${f.name}`);
  if (paths.length) await removePaths(paths);
}
