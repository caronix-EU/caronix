"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "../../lib/supabaseClient";

function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();

  const rawNext = searchParams.get("next");
  const next = rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : null;
  const isAdminLogin = !!next && (next === "/admin" || next.startsWith("/admin/"));

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (error) {
      setError("Inloggen mislukt. Controleer je gegevens.");
    } else {
      router.push(next ?? "/dashboard");
    }
  }

  const inputStyle = { borderColor: "#2A2E34", color: "#F2F3F4" };
  const wordmark = { color: "#F2F3F4", fontFamily: "'Space Grotesk', sans-serif", fontWeight: 700 };

  if (!isAdminLogin) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center" style={{ backgroundColor: "#08090B" }}>
        <form onSubmit={handleLogin} className="w-full max-w-sm p-8 rounded-md border" style={{ borderColor: "#1E2126", backgroundColor: "#0E1013" }}>
          <h1 className="text-xl mb-6" style={{ color: "#F2F3F4", fontFamily: "'Space Grotesk', sans-serif", fontWeight: 600 }}>
            Inloggen
          </h1>
          <input type="email" placeholder="E-mailadres" value={email} onChange={(e) => setEmail(e.target.value)} required
            className="w-full mb-3 px-3 py-2 rounded-sm border bg-transparent outline-none text-sm" style={inputStyle} />
          <input type="password" placeholder="Wachtwoord" value={password} onChange={(e) => setPassword(e.target.value)} required
            className="w-full mb-4 px-3 py-2 rounded-sm border bg-transparent outline-none text-sm" style={inputStyle} />
          {error && <p className="text-xs mb-3" style={{ color: "#C0524E" }}>{error}</p>}
          <button type="submit" disabled={loading} className="w-full py-2 rounded-sm text-sm" style={{ backgroundColor: "#2E5A94", color: "#F2F3F4" }}>
            {loading ? "Bezig..." : "Inloggen"}
          </button>
        </form>
      </div>
    );
  }

  // Beheer-variant: duidelijk voor medewerkers, met verwijzing voor klanten
  return (
    <div className="min-h-screen w-full flex flex-col" style={{ backgroundColor: "#08090B" }}>
      <div className="flex items-center justify-between px-6 md:px-10 py-4 border-b" style={{ borderColor: "#1E2126" }}>
        <Link href="/" className="text-lg tracking-tight" style={wordmark}>CARONIX</Link>
        <Link href="/" className="text-sm" style={{ color: "#8A929C" }}>← Terug naar home</Link>
      </div>

      <div className="flex-1 flex items-center justify-center px-6 py-10">
        <div className="w-full max-w-sm">
          <div className="flex items-center gap-2 mb-3">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#7FA8D9" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="4" y="11" width="16" height="10" rx="2" />
              <path d="M8 11V7a4 4 0 0 1 8 0v4" />
            </svg>
            <span className="text-xs tracking-widest uppercase" style={{ color: "#7FA8D9" }}>Beheeromgeving</span>
          </div>

          <form onSubmit={handleLogin} className="p-8 rounded-md border" style={{ borderColor: "#1E2126", backgroundColor: "#0E1013" }}>
            <h1 className="text-xl mb-2" style={{ color: "#F2F3F4", fontFamily: "'Space Grotesk', sans-serif", fontWeight: 600 }}>
              Inloggen voor beheerders
            </h1>
            <p className="text-sm mb-6" style={{ color: "#8A929C" }}>
              Deze omgeving is alleen bedoeld voor medewerkers van Caronix.
            </p>

            <input type="email" placeholder="E-mailadres beheerder" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username"
              className="w-full mb-3 px-3 py-2 rounded-sm border bg-transparent outline-none text-sm" style={inputStyle} />
            <input type="password" placeholder="Wachtwoord" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password"
              className="w-full mb-4 px-3 py-2 rounded-sm border bg-transparent outline-none text-sm" style={inputStyle} />
            {error && <p className="text-xs mb-3" style={{ color: "#C0524E" }}>{error}</p>}
            <button type="submit" disabled={loading} className="w-full py-2 rounded-sm text-sm" style={{ backgroundColor: "#2E5A94", color: "#F2F3F4" }}>
              {loading ? "Bezig..." : "Inloggen"}
            </button>
          </form>

          <div className="mt-6 p-4 rounded-md border text-sm" style={{ borderColor: "#1E2126", color: "#8A929C" }}>
            <span style={{ color: "#F2F3F4" }}>Bent u klant of autobedrijf?</span>{" "}
            Hier is geen inlog nodig: bekijk ons aanbod op de{" "}
            <Link href="/voorraad" className="underline" style={{ color: "#7FA8D9" }}>voorraadpagina</Link>{" "}
            of neem{" "}
            <Link href="/contact" className="underline" style={{ color: "#7FA8D9" }}>contact</Link>{" "}
            met ons op.
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen w-full" style={{ backgroundColor: "#08090B" }} />}>
      <LoginForm />
    </Suspense>
  );
}
