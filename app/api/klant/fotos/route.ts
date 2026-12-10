import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };
const BUCKET = "dossier-documenten";
const UUID = /^[0-9a-f-]{36}$/i;

const fout = (status: number, error: string) => Response.json({ error }, { status, headers: NO_STORE });

/**
 * GET /api/klant/fotos?dossiers=<id,id,...>[&eerste=1]
 * Geeft per dossier tijdelijke links (1 uur) naar de eigen foto's, of alleen de eerste foto (eerste=1).
 * De database bepaalt welke dossiers de ingelogde gebruiker mag zien; andere id's komen gewoon niet terug.
 */
export async function GET(req: Request) {
  const header = req.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (!token) return fout(401, "Niet ingelogd.");

  const params = new URL(req.url).searchParams;
  const ids = (params.get("dossiers") ?? "").split(",").filter((x) => UUID.test(x)).slice(0, 50);
  if (ids.length === 0) return Response.json({}, { headers: NO_STORE });
  const alleenEerste = params.get("eerste") === "1";

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return fout(500, "Serverinstelling ontbreekt.");
  const alsGebruiker = createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const perDossier = new Map<string, string[]>();
  if (alleenEerste) {
    // Eén opvraag per dossier: zo werkt het ook als er in totaal veel foto's zijn (opvragen is beperkt tot 1000 rijen).
    await Promise.all(ids.map(async (id) => {
      const { data } = await alsGebruiker.from("dossier_fotos").select("pad").eq("dossier_id", id).order("volgorde").limit(1);
      if (data?.[0]) perDossier.set(id, [data[0].pad]);
    }));
  } else {
    const { data } = await alsGebruiker.from("dossier_fotos").select("dossier_id, pad").in("dossier_id", ids).order("volgorde");
    for (const r of data ?? []) perDossier.set(r.dossier_id, [...(perDossier.get(r.dossier_id) ?? []), r.pad]);
  }

  const alleenPaden = [...perDossier.values()].flat();
  const urlVoorPad = new Map<string, string>();
  if (alleenPaden.length) {
    const { data, error } = await supabaseAdmin().storage.from(BUCKET).createSignedUrls(alleenPaden, 3600);
    if (error) return fout(500, "Foto's laden mislukt.");
    for (const s of data ?? []) if (s.path && s.signedUrl) urlVoorPad.set(s.path, s.signedUrl);
  }

  const result: Record<string, string[]> = {};
  for (const [id, paden] of perDossier) result[id] = paden.map((p) => urlVoorPad.get(p)).filter((u): u is string => !!u);
  return Response.json(result, { headers: NO_STORE });
}
