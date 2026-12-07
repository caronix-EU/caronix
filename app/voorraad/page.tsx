import type { Metadata } from "next";
import { supabase } from "../../lib/supabaseClient";
import DashboardClient from "./DashboardClient";

// Zorgt dat de voorraad bij elk bezoek vers wordt opgehaald (geen verouderde cache)
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { count } = await supabase.from("vehicles").select("*", { count: "exact", head: true })
    .eq("status", "beschikbaar");

  const title = "Voorraad | Caronix";
  const description = `Bekijk het actuele aanbod van Caronix${
    count ? ` met ${count} occasions` : ""
  }. B2B autohandel en EU sourcing van personenauto's.`;

  return {
    title,
    description,
    alternates: { canonical: "/voorraad" },
    openGraph: { title, description },
  };
}

export default async function VoorraadPage() {
  const { data } = await supabase
    .from("vehicles")
    .select("*")
    .eq("status", "beschikbaar")
    .order("created_at", { ascending: false });

  return <DashboardClient initialVehicles={data ?? []} />;
}
