"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "./supabaseClient";

/** Stuurt iedereen die niet als beheerder is ingelogd weg van deze pagina. */
export function useAdminGate() {
  const router = useRouter();
  useEffect(() => {
    (async () => {
      const { data: s } = await supabase.auth.getSession();
      if (!s.session) { router.replace(`/login?next=${encodeURIComponent(window.location.pathname)}`); return; }
      const { data: admin } = await supabase.rpc("is_caronix_admin");
      if (admin !== true) router.replace("/");
    })();
  }, [router]);
}
