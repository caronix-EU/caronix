import { supabaseAdmin } from "./supabaseAdmin";

function json(status: number, error: string) {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * Controleert server-side of de aanvrager is ingelogd EN op de ADMIN_EMAIL-lijst staat.
 * Geeft een Response (401/403/500) terug bij falen, anders het e-mailadres.
 */
export async function requireAdmin(req: Request): Promise<{ email: string } | Response> {
  const allowed = (process.env.ADMIN_EMAIL ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (allowed.length === 0) return json(500, "ADMIN_EMAIL is niet ingesteld op de server.");

  const header = req.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (!token) return json(401, "Niet ingelogd.");

  const { data, error } = await supabaseAdmin().auth.getUser(token);
  const email = data?.user?.email?.toLowerCase();
  if (error || !email) return json(401, "Sessie ongeldig of verlopen. Log opnieuw in.");
  if (!allowed.includes(email)) return json(403, "Geen toegang.");
  return { email };
}
