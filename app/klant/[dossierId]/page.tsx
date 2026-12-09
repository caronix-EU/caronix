"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";

type Dossier = { id: string; merk: string | null; model: string | null; uitvoering: string | null; kleur: string | null; brandstof: string | null; km: number | null; eerste_registratie: string | null; vin: string | null; foto_urls: string[] | null; verkocht_op: string | null };
type Doc = { id: string; soort: string; bestandsnaam: string; geupload_op: string };

const C = { bg: "#08090B", card: "#0E1013", line: "#1E2126", text: "#F2F3F4", mute: "#8A929C", body: "#B7BEC7", accent: "#7FA8D9", good: "#30A46C" };
const SOORTEN: [string, string][] = [["factuur", "Verkoopfactuur"], ["transport", "Transportfactuur"], ["cmr", "CMR"], ["kenteken", "Kopie kentekenpapieren"], ["betaling", "Betaalbevestiging"], ["diversen", "Overige documenten"]];
const fmtDate = (iso: string | null) => (iso ? iso.split("T")[0].split("-").reverse().join("-") : "-");

function Detail() {
  const router = useRouter();
  const pathname = usePathname();
  const { dossierId } = useParams<{ dossierId: string }>();
  const als = useSearchParams().get("als");
  const [dossier, setDossier] = useState<Dossier | null>(null);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [state, setState] = useState<"laden" | "klaar" | "geen">("laden");
  const [fout, setFout] = useState<string | null>(null);
  const terug = `/klant${als ? `?als=${als}` : ""}`;

  useEffect(() => {
    (async () => {
      const { data: s } = await supabase.auth.getSession();
      if (!s.session) { router.replace(`/login?next=${encodeURIComponent(pathname + (als ? `?als=${als}` : ""))}`); return; }
      const [{ data: d }, { data: dd }] = await Promise.all([
        supabase.from("dossiers").select("id, merk, model, uitvoering, kleur, brandstof, km, eerste_registratie, vin, foto_urls, verkocht_op").eq("id", dossierId).maybeSingle(),
        supabase.from("dossier_documenten").select("id, soort, bestandsnaam, geupload_op").eq("dossier_id", dossierId).order("geupload_op"),
      ]);
      if (!d) { setState("geen"); return; }
      setDossier(d as Dossier); setDocs((dd ?? []) as Doc[]); setState("klaar");
    })();
  }, [dossierId, router, pathname, als]);

  async function openen(doc: Doc) {
    setFout(null);
    const tab = window.open("", "_blank"); // meteen openen, anders blokkeert de browser het venster
    try {
      const { data: s } = await supabase.auth.getSession();
      const res = await fetch(`/api/klant/documenten/${doc.id}`, { headers: { Authorization: `Bearer ${s.session?.access_token}` } });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.url) throw new Error(json.error || "Openen mislukt.");
      if (tab) tab.location.replace(json.url); else window.location.assign(json.url);
    } catch (e) {
      tab?.close();
      setFout(e instanceof Error ? e.message : "Openen mislukt.");
    }
  }

  const specs: [string, string][] = dossier ? [
    ["1e registratie", fmtDate(dossier.eerste_registratie)],
    ["Kilometerstand", dossier.km != null ? `${dossier.km.toLocaleString("nl-NL")} km` : "-"],
    ["Brandstof", dossier.brandstof || "-"],
    ["Kleur", dossier.kleur || "-"],
    ["Chassisnummer", dossier.vin || "-"],
    ["Gekocht op", fmtDate(dossier.verkocht_op)],
  ] : [];

  return (
    <div style={{ background: C.bg, minHeight: "100vh", color: C.body }}>
      <div className="flex items-center justify-between px-6 md:px-10 py-4 border-b" style={{ borderColor: C.line }}>
        <span className="text-lg tracking-tight" style={{ color: C.text, fontWeight: 700 }}>CARONIX</span>
        <Link href={terug} className="text-sm" style={{ color: C.mute }}>← Mijn auto&apos;s</Link>
      </div>

      <div className="px-6 md:px-10 py-8 max-w-5xl mx-auto">
        {state === "laden" && <p style={{ color: C.mute }}>Laden…</p>}
        {state === "geen" && <p>Deze auto is niet gevonden, of u heeft er geen toegang toe. <Link href={terug} className="underline" style={{ color: C.accent }}>Terug</Link></p>}

        {state === "klaar" && dossier && (<>
          <h1 className="text-2xl md:text-3xl" style={{ color: C.text, fontFamily: "'Space Grotesk', sans-serif", fontWeight: 600 }}>{dossier.merk} {dossier.model}</h1>
          <p className="mt-1 text-sm">{dossier.uitvoering}</p>

          <dl className="mt-6 grid grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-3 text-sm">
            {specs.map(([k, v]) => (
              <div key={k} className="border-b pb-2" style={{ borderColor: C.line }}>
                <dt className="text-xs" style={{ color: C.mute }}>{k}</dt><dd style={{ color: C.text }}>{v}</dd>
              </div>
            ))}
          </dl>

          <h2 className="mt-10 mb-3 text-lg" style={{ color: C.text, fontWeight: 600 }}>Documenten</h2>
          {fout && <p className="mb-3 text-sm" style={{ color: "#C0524E" }}>{fout}</p>}
          <div className="rounded-md border" style={{ borderColor: C.line, background: C.card }}>
            {SOORTEN.map(([soort, label]) => {
              const lijst = docs.filter((d) => d.soort === soort);
              return (
                <div key={soort} className="flex items-start justify-between gap-4 px-4 py-3 border-b last:border-b-0" style={{ borderColor: C.line }}>
                  <span style={{ color: C.text }}>{label}</span>
                  <span className="text-sm text-right">
                    {lijst.length === 0 ? <span style={{ color: C.mute }}>Nog niet beschikbaar</span> : lijst.map((d) => (
                      <button key={d.id} onClick={() => openen(d)} className="block underline" style={{ color: C.accent }}>
                        {d.bestandsnaam} openen
                      </button>
                    ))}
                  </span>
                </div>
              );
            })}
          </div>

          {(dossier.foto_urls?.length ?? 0) > 0 && (<>
            <h2 className="mt-10 mb-3 text-lg" style={{ color: C.text, fontWeight: 600 }}>Foto&apos;s</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {dossier.foto_urls!.map((u, i) => (
                <a key={u} href={u} target="_blank" rel="noopener noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={u} alt={`${dossier.merk} ${dossier.model} foto ${i + 1}`} loading={i < 2 ? "eager" : "lazy"} className="w-full rounded" style={{ background: "#12151A" }} />
                </a>
              ))}
            </div>
          </>)}
        </>)}
      </div>
    </div>
  );
}

export default function DossierPage() {
  return <Suspense fallback={<div style={{ background: C.bg, minHeight: "100vh" }} />}><Detail /></Suspense>;
}
