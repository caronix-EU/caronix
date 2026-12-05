import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const B2B_BUCKET = "b2b-photos";

let client: SupabaseClient | null = null;

/** Server-only client met de service role key. Nooit in client-code importeren. */
export function supabaseAdmin(): SupabaseClient {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase-omgevingsvariabelen ontbreken op de server.");
  client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}
