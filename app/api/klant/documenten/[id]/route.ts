import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };
const BUCKET = "dossier-documenten";

const fout = (status: number, error: string) => Response.json({ error }, { status, headers: NO_STORE });

/**
 * Geeft een tijdelijke link (2 minuten) naar één document.
 * De toegangscontrole doet de database zelf: het document wordt opgevraagd MET het token van de
 * ingelogde gebruiker, dus alleen een eigen document (of als beheerder) komt terug.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const header = req.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (!token) return fout(401, "Niet ingelogd.");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fout(404, "Document niet gevonden.");

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return fout(500, "Serverinstelling ontbreekt.");

  const alsGebruiker = createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: doc } = await alsGebruiker.from("dossier_documenten").select("pad").eq("id", id).maybeSingle();
  // Zelfde antwoord bij "bestaat niet" en "geen toegang": zo lekt er niets uit.
  if (!doc) return fout(404, "Document niet gevonden.");

  const { data, error } = await supabaseAdmin().storage.from(BUCKET).createSignedUrl(doc.pad, 120);
  if (error || !data) return fout(500, "Document openen mislukt.");
  return Response.json({ url: data.signedUrl }, { headers: NO_STORE });
}
