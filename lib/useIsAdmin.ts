"use client";

import { useEffect, useState } from "react";
import { supabase } from "./supabaseClient";

/** True alleen als de ingelogde gebruiker de beheerder is (niet zomaar iedere ingelogde gebruiker). */
export function useIsAdmin(): boolean {
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    const controleer = async (heeftSessie: boolean) => {
      if (!heeftSessie) { setIsAdmin(false); return; }
      const { data } = await supabase.rpc("is_caronix_admin");
      setIsAdmin(data === true);
    };
    supabase.auth.getSession().then(({ data }) => controleer(!!data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, sessie) => { controleer(!!sessie); });
    return () => listener.subscription.unsubscribe();
  }, []);

  return isAdmin;
}
