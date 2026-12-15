"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";

const C = { bg: "#08090B", card: "#0E1013", line: "#1E2126", text: "#F2F3F4", mute: "#8A929C", body: "#B7BEC7", accent: "#2E5A94", bad: "#C0524E", good: "#30A46C" };
const input: React.CSSProperties = { background: "transparent", border: `1px solid #2A2E34`, borderRadius: 6, padding: "10px 12px", color: C.text, fontSize: 15, width: "100%", outline: "none" };

export default function KlantInloggen() {
  const router = useRouter();
  const [stap, setStap] = useState<"mail" | "code">("mail");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [wacht, setWacht] = useState(0);

  // Al ingelogd? Dan meteen naar het dashboard.
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { if (data.session) router.replace("/klant"); });
  }, [router]);

  useEffect(() => {
    if (wacht <= 0) return;
    const t = setTimeout(() => setWacht((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wacht]);

  async function codeVersturen(e?: React.FormEvent) {
    e?.preventDefault();
    setFout(null); setInfo(null);
    const adres = email.trim().toLowerCase();
    if (!adres) { setFout("Vul uw e-mailadres in."); return; }
    setBezig(true);
    const { error } = await supabase.auth.signInWithOtp({ email: adres, options: { shouldCreateUser: false } });
    setBezig(false);
    // Bewust dezelfde melding of het adres bekend is of niet: zo lekt er niet uit wie klant is.
    if (error && error.status === 429) { setFout("U heeft te snel achter elkaar een code aangevraagd. Probeer het over een minuut opnieuw."); return; }
    setEmail(adres); setStap("code"); setWacht(60);
    setInfo("Als dit e-mailadres bij ons bekend is, heeft u zojuist een code ontvangen. Controleer eventueel uw ongewenste e-mail.");
  }

  async function inloggen(e: React.FormEvent) {
    e.preventDefault();
    setFout(null);
    const token = code.replace(/\s/g, "");
    if (!/^\d{6,10}$/.test(token)) { setFout("Vul de cijfercode uit de e-mail in."); return; }
    setBezig(true);
    const { error } = await supabase.auth.verifyOtp({ email, token, type: "email" });
    setBezig(false);
    if (error) { setFout("Deze code is onjuist of verlopen. Vraag eventueel een nieuwe code aan."); return; }
    router.replace("/klant");
  }

  return (
    <div style={{ background: C.bg, minHeight: "100vh", color: C.body }} className="flex flex-col">
      <div className="flex items-center justify-between px-6 md:px-10 py-4 border-b" style={{ borderColor: C.line }}>
        <Link href="/" className="text-lg tracking-tight" style={{ color: C.text, fontWeight: 700 }}>CARONIX</Link>
        <Link href="/" className="text-sm" style={{ color: C.mute }}>← Terug naar home</Link>
      </div>

      <div className="flex-1 flex items-center justify-center px-6 py-10">
        <div className="w-full max-w-sm">
          <form onSubmit={stap === "mail" ? codeVersturen : inloggen} className="p-8 rounded-md border" style={{ borderColor: C.line, background: C.card }}>
            <h1 className="text-xl mb-1" style={{ color: C.text, fontFamily: "'Space Grotesk', sans-serif", fontWeight: 600 }}>Klantdossier</h1>
            <p className="text-sm mb-6" style={{ color: C.mute }}>
              {stap === "mail" ? "Vul uw e-mailadres in. U ontvangt een inlogcode, een wachtwoord is niet nodig." : `We hebben een code gestuurd naar ${email}.`}
            </p>

            {stap === "mail" ? (
              <input type="email" required autoFocus autoComplete="email" placeholder="E-mailadres" value={email} onChange={(e) => setEmail(e.target.value)} style={{ ...input, marginBottom: 16 }} />
            ) : (
              <input inputMode="numeric" autoComplete="one-time-code" required autoFocus maxLength={12} placeholder="Inlogcode" value={code} onChange={(e) => setCode(e.target.value)}
                style={{ ...input, marginBottom: 16, fontSize: 22, letterSpacing: 6, textAlign: "center" }} />
            )}

            {info && stap === "code" && <p className="text-xs mb-3" style={{ color: C.mute }}>{info}</p>}
            {fout && <p className="text-sm mb-3" style={{ color: C.bad }}>{fout}</p>}

            <button type="submit" disabled={bezig} className="w-full py-2.5 rounded text-sm" style={{ background: C.accent, color: C.text }}>
              {bezig ? "Bezig..." : stap === "mail" ? "Stuur mij een code" : "Inloggen"}
            </button>

            {stap === "code" && (
              <div className="mt-4 flex justify-between text-xs" style={{ color: C.mute }}>
                <button type="button" onClick={() => { setStap("mail"); setCode(""); setFout(null); setInfo(null); }}>Ander e-mailadres</button>
                <button type="button" disabled={wacht > 0 || bezig} onClick={() => codeVersturen()} style={{ opacity: wacht > 0 ? 0.5 : 1 }}>
                  {wacht > 0 ? `Nieuwe code over ${wacht}s` : "Nieuwe code aanvragen"}
                </button>
              </div>
            )}
          </form>

          <p className="mt-6 text-xs text-center" style={{ color: C.mute }}>
            Toegang nodig of problemen met inloggen? Mail naar <a href="mailto:info@caronix.nl" className="underline" style={{ color: C.text }}>info@caronix.nl</a>.
          </p>
        </div>
      </div>
    </div>
  );
}
