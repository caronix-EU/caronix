"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";

type Dossier = { id: string; merk: string | null; model: string | null; uitvoering: string | null; verkocht_op: string | null; foto_urls: string[] | null; aflever_compleet: boolean; aflever_plaats: string | null };

const C = { bg: "#08090B", card: "#0E1013", line: "#1E2126", text: "#F2F3F4", mute: "#8A929C", body: "#B7BEC7", accent: "#7FA8D9" };
const fmtDate = (iso: string | null) => (iso ? iso.split("-").reverse().join("-") : "");

function Dashboard() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const als = params.get("als");
  const [state, setState] = useState<"laden" | "kies-klant" | "klaar" | "fout">("laden");
  const [bedrijf, setBedrijf] = useState<string>("");
  const [dossiers, setDossiers] = useState<Dossier[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [thumbs, setThumbs] = useState<Record<string, string[]>>({});

  useEffect(() => {
    (async () => {
      const { data: s } = await supabase.auth.getSession();
      if (!s.session) {
        router.replace(als ? `/login?next=${encodeURIComponent(`${pathname}?als=${als}`)}` : "/klant/inloggen");
        return;
      }
      const { data: admin } = await supabase.rpc("is_caronix_admin");
      setIsAdmin(admin === true);
      if (admin === true && !als) { setState("kies-klant"); return; }

      // De database filtert zelf: een klant krijgt alleen de eigen dossiers terug.
      let q = supabase.from("dossiers").select("id, merk, model, uitvoering, verkocht_op, foto_urls, aflever_compleet, aflever_plaats")
        .order("verkocht_op", { ascending: false, nullsFirst: false }).order("aangemaakt_op", { ascending: false });
      let k = supabase.from("klanten").select("bedrijfsnaam").limit(1);
      if (admin === true && als) { q = q.eq("klant_id", als); k = k.eq("id", als); }
      const [{ data: d, error }, { data: kl }] = await Promise.all([q, k]);
      if (error) { setState("fout"); return; }
      const lijst = (d ?? []) as Dossier[];
      setDossiers(lijst);
      setBedrijf(kl?.[0]?.bedrijfsnaam ?? "");
      setState("klaar");

      // Dossiers zonder voorraadfoto: eerste eigen foto ophalen (tijdelijke link).
      const zonder = lijst.filter((x) => !x.foto_urls?.[0]).map((x) => x.id);
      if (zonder.length) {
        fetch(`/api/klant/fotos?eerste=1&dossiers=${zonder.join(",")}`, { headers: { Authorization: `Bearer ${s.session.access_token}` } })
          .then((r) => (r.ok ? r.json() : {}))
          .then((j) => setThumbs(j))
          .catch(() => {});
      }
    })();
  }, [router, pathname, als]);

  const suffix = als && isAdmin ? `?als=${als}` : "";

  return (
    <div style={{ background: C.bg, minHeight: "100vh", color: C.body }}>
      <div className="flex items-center justify-between px-6 md:px-10 py-4 border-b" style={{ borderColor: C.line }}>
        <span className="text-lg tracking-tight" style={{ color: C.text, fontWeight: 700 }}>CARONIX</span>
        <div className="flex items-center gap-4 text-sm">
          {bedrijf && <span style={{ color: C.mute }}>{bedrijf}</span>}
          {!isAdmin && (
            <button style={{ color: C.mute }} onClick={async () => { await supabase.auth.signOut(); router.push("/"); }}>Uitloggen</button>
          )}
        </div>
      </div>

      {isAdmin && (
        <div className="px-6 md:px-10 py-3 text-sm flex items-center justify-between" style={{ background: "#13202F", color: "#BFD4EE" }}>
          <span>Beheerdersweergave{bedrijf ? `: zo ziet ${bedrijf} dit dashboard.` : "."}</span>
          <Link href="/admin/klanten" className="underline">← Terug naar beheer</Link>
        </div>
      )}

      <div className="px-6 md:px-10 py-8 max-w-5xl mx-auto">
        <h1 className="text-2xl mb-6" style={{ color: C.text, fontFamily: "'Space Grotesk', sans-serif", fontWeight: 600 }}>Mijn auto&apos;s</h1>

        {state === "laden" && <p style={{ color: C.mute }}>Laden…</p>}
        {state === "fout" && <p style={{ color: "#C0524E" }}>Er ging iets mis bij het laden. Probeer het later opnieuw.</p>}
        {state === "kies-klant" && (
          <p>Kies in het beheer eerst een klant en gebruik daar <b>Bekijk als klant</b>. <Link href="/admin/klanten" className="underline" style={{ color: C.accent }}>Naar klanten</Link></p>
        )}
        {state === "klaar" && dossiers.length === 0 && <p style={{ color: C.mute }}>Er zijn nog geen auto&apos;s beschikbaar in uw dossier.</p>}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {dossiers.map((d) => (
            <Link key={d.id} href={`/klant/${d.id}${suffix}`} className="block rounded-md border overflow-hidden" style={{ borderColor: C.line, background: C.card }}>
              {(d.foto_urls?.[0] ?? thumbs[d.id]?.[0]) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={d.foto_urls?.[0] ?? thumbs[d.id][0]} alt="" loading="lazy" className="w-full object-cover" style={{ aspectRatio: "3 / 2" }} />
              ) : <div style={{ aspectRatio: "3 / 2", background: "#12151A" }} />}
              <div className="p-4">
                <div style={{ color: C.text, fontWeight: 600 }}>{d.merk} {d.model}</div>
                <div className="text-sm" style={{ color: C.mute }}>{d.uitvoering}</div>
                {d.verkocht_op && <div className="text-xs mt-2" style={{ color: C.mute }}>Gekocht op {fmtDate(d.verkocht_op)}</div>}
                {d.aflever_compleet
                  ? <div className="text-xs mt-1" style={{ color: C.mute }}>Levering: {d.aflever_plaats}</div>
                  : <div className="text-xs mt-1" style={{ color: "#E8A33D" }}>Afleveradres nog door te geven</div>}
              </div>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function KlantPage() {
  return <Suspense fallback={<div style={{ background: C.bg, minHeight: "100vh" }} />}><Dashboard /></Suspense>;
}
