import { requireAdmin } from "@/lib/server/requireAdmin";
import { supabaseAdmin } from "@/lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };
const UUID = /^[0-9a-f-]{36}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

type Ctx = { params: Promise<{ id: string }> };
const fout = (status: number, error: string) => Response.json({ error }, { status, headers: NO_STORE });
const adminAdressen = () => (process.env.ADMIN_EMAIL ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);

async function zoekGebruikerOpEmail(email: string): Promise<string | null> {
  const sb = supabaseAdmin();
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) return null;
    const gevonden = data.users.find((u) => (u.email ?? "").toLowerCase() === email);
    if (gevonden) return gevonden.id;
    if (data.users.length < 1000) break;
  }
  return null;
}

/** Wie heeft er al toegang tot het dossier van deze klant? */
export async function GET(req: Request, { params }: Ctx) {
  const auth = await requireAdmin(req);
  if (auth instanceof Response) return auth;
  const { id } = await params;
  if (!UUID.test(id)) return fout(404, "Klant niet gevonden.");
  const sb = supabaseAdmin();
  const { data: koppelingen } = await sb.from("klant_gebruikers").select("user_id").eq("klant_id", id);
  const lijst = await Promise.all((koppelingen ?? []).map(async (k) => {
    const { data } = await sb.auth.admin.getUserById(k.user_id);
    return { userId: k.user_id as string, email: data.user?.email ?? "(onbekend)" };
  }));
  return Response.json(lijst, { headers: NO_STORE });
}

/** Geeft een bedrijf toegang: maakt de inlog aan en koppelt hem aan de klant. Er wordt geen e-mail verstuurd. */
export async function POST(req: Request, { params }: Ctx) {
  const auth = await requireAdmin(req);
  if (auth instanceof Response) return auth;
  const { id } = await params;
  if (!UUID.test(id)) return fout(404, "Klant niet gevonden.");

  const body = await req.json().catch(() => ({}));
  const email = String(body.email ?? "").trim().toLowerCase();
  if (!EMAIL.test(email)) return fout(400, "Vul een geldig e-mailadres in.");
  if (adminAdressen().includes(email)) return fout(400, "Dit is een beheerdersadres en kan niet als klantlogin worden gebruikt.");

  const sb = supabaseAdmin();
  const { data: klant } = await sb.from("klanten").select("id").eq("id", id).maybeSingle();
  if (!klant) return fout(404, "Klant niet gevonden.");

  // Voor nu: één inlog per bedrijf
  const { data: bestaand } = await sb.from("klant_gebruikers").select("user_id").eq("klant_id", id);
  if (bestaand?.length) return fout(409, "Deze klant heeft al een inlog. Trek die eerst in.");

  let userId: string | null = null;
  let nieuwAangemaakt = false;
  const aangemaakt = await sb.auth.admin.createUser({ email, email_confirm: true });
  if (aangemaakt.data.user) {
    userId = aangemaakt.data.user.id;
    nieuwAangemaakt = true;
  } else {
    userId = await zoekGebruikerOpEmail(email);
    if (!userId) return fout(500, `Inlog aanmaken mislukt: ${aangemaakt.error?.message ?? "onbekende fout"}`);
  }

  const { error } = await sb.from("klant_gebruikers").insert({ user_id: userId, klant_id: id });
  if (error) {
    if (nieuwAangemaakt) await sb.auth.admin.deleteUser(userId); // niets half achterlaten
    return fout(error.code === "23505" ? 409 : 500, error.code === "23505" ? "Dit e-mailadres hoort al bij een ander bedrijf." : error.message);
  }
  return Response.json({ userId, email }, { status: 201, headers: NO_STORE });
}

/** Trekt de toegang in. De inlog zelf wordt verwijderd als hij nergens anders aan hangt. */
export async function DELETE(req: Request, { params }: Ctx) {
  const auth = await requireAdmin(req);
  if (auth instanceof Response) return auth;
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const userId = String(body.userId ?? "");
  if (!UUID.test(id) || !UUID.test(userId)) return fout(400, "Ongeldig verzoek.");

  const sb = supabaseAdmin();
  const { error } = await sb.from("klant_gebruikers").delete().eq("klant_id", id).eq("user_id", userId);
  if (error) return fout(500, error.message);

  const { data: rest } = await sb.from("klant_gebruikers").select("user_id").eq("user_id", userId);
  if (!rest?.length) {
    const { data } = await sb.auth.admin.getUserById(userId);
    const mail = (data.user?.email ?? "").toLowerCase();
    if (mail && !adminAdressen().includes(mail)) await sb.auth.admin.deleteUser(userId);
  }
  return Response.json({ ok: true }, { headers: NO_STORE });
}
