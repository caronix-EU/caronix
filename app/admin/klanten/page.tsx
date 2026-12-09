"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";

type Klant = { id: string; bedrijfsnaam: string; contact_email: string | null };
type Doc = { id: string; dossier_id: string; soort: string; bestandsnaam: string; pad: string; grootte: number | null };
type Dossier = { id: string; klant_id: string; vehicle_id: number | null; merk: string | null; model: string | null; uitvoering: string | null; verkocht_op: string | null; gearchiveerd: boolean; foto_urls: string[] | null; docs: Doc[] };
type Vehicle = { id: number; voertuignummer: number; brand: string | null; model: string | null; uitvoering: string | null; color: string | null; fuel: string | null; km: number | null; registration: string | null; vin: string | null; photo_urls: string[] | null; status: string };

const BUCKET = "dossier-documenten";
const SOORTEN: [string, string][] = [["factuur", "Verkoopfactuur"], ["transport", "Transportfactuur"], ["cmr", "CMR"], ["kenteken", "Kopie kentekenpapieren"], ["betaling", "Betaalbevestiging"], ["diversen", "Overige documenten"]];
const TOEGESTAAN = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
const C = { bg: "#08090B", card: "#0E1013", text: "#F2F3F4", mute: "#8A929C", body: "#B7BEC7", line: "#1E2126", accent: "#4C8DF6", bad: "#E5484D", good: "#30A46C" };

const btn = (primary = false, danger = false): React.CSSProperties => ({
  padding: "6px 12px", borderRadius: 6, fontSize: 13, cursor: "pointer",
  border: `1px solid ${danger ? C.bad : primary ? C.accent : C.line}`,
  background: primary ? C.accent : "transparent", color: primary ? "#fff" : danger ? C.bad : C.text,
});
const inp: React.CSSProperties = { background: "transparent", border: `1px solid ${C.line}`, borderRadius: 6, padding: "6px 10px", color: C.text, fontSize: 13 };
const schoon = (n: string) => n.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80);
const fmtMB = (b: number | null) => (b ? `${(b / 1024 / 1024).toFixed(1)} MB` : "");

export default function KlantenBeheer() {
  const router = useRouter();
  const [toegang, setToegang] = useState<"laden" | "ja" | "nee">("laden");
  const [klanten, setKlanten] = useState<Klant[]>([]);
  const [gekozen, setGekozen] = useState<string | null>(null);
  const [dossiers, setDossiers] = useState<Dossier[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [nieuwNaam, setNieuwNaam] = useState("");
  const [nieuwMail, setNieuwMail] = useState("");
  const [autoId, setAutoId] = useState("");
  const [datum, setDatum] = useState(() => new Date().toISOString().slice(0, 10));

  const run = useCallback(async (label: string, fn: () => Promise<void>) => {
    setBusy(label); setMsg(null);
    try { await fn(); } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : "Er ging iets mis." }); }
    finally { setBusy(null); }
  }, []);

  const laadKlanten = useCallback(async () => {
    const { data, error } = await supabase.from("klanten").select("id, bedrijfsnaam, contact_email").order("bedrijfsnaam");
    if (error) throw new Error(error.message);
    setKlanten((data ?? []) as Klant[]);
  }, []);

  const laadDossiers = useCallback(async (klantId: string) => {
    const { data: d, error } = await supabase.from("dossiers")
      .select("id, klant_id, vehicle_id, merk, model, uitvoering, verkocht_op, gearchiveerd, foto_urls")
      .eq("klant_id", klantId).order("aangemaakt_op", { ascending: false });
    if (error) throw new Error(error.message);
    const ids = (d ?? []).map((x) => x.id);
    const { data: docs } = ids.length
      ? await supabase.from("dossier_documenten").select("id, dossier_id, soort, bestandsnaam, pad, grootte").in("dossier_id", ids).order("geupload_op")
      : { data: [] as Doc[] };
    setDossiers((d ?? []).map((x) => ({ ...(x as Omit<Dossier, "docs">), docs: ((docs ?? []) as Doc[]).filter((y) => y.dossier_id === x.id) })));
  }, []);

  useEffect(() => {
    (async () => {
      const { data: s } = await supabase.auth.getSession();
      if (!s.session) { router.replace("/login?next=/admin/klanten"); return; }
      const { data: admin } = await supabase.rpc("is_caronix_admin");
      if (admin !== true) { setToegang("nee"); return; }
      setToegang("ja");
      try {
        await laadKlanten();
        const { data: v } = await supabase.from("vehicles")
          .select("id, voertuignummer, brand, model, uitvoering, color, fuel, km, registration, vin, photo_urls, status").order("created_at", { ascending: false });
        setVehicles((v ?? []) as Vehicle[]);
      } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : "Laden mislukt." }); }
    })();
  }, [router, laadKlanten]);

  const kies = (id: string) => run("Laden…", async () => { setGekozen(id); await laadDossiers(id); });
  const klant = klanten.find((k) => k.id === gekozen) ?? null;

  const addKlant = () => run("Opslaan…", async () => {
    if (!nieuwNaam.trim()) throw new Error("Vul een bedrijfsnaam in.");
    const { data, error } = await supabase.from("klanten").insert({ bedrijfsnaam: nieuwNaam.trim(), contact_email: nieuwMail.trim() || null }).select("id").single();
    if (error) throw new Error(error.message);
    setNieuwNaam(""); setNieuwMail(""); await laadKlanten();
    setGekozen(data.id); await laadDossiers(data.id);
    setMsg({ ok: true, text: "Klant aangemaakt. De klant heeft nog geen toegang en merkt hier niets van." });
  });

  const delKlant = (k: Klant) => {
    if (!window.confirm(`${k.bedrijfsnaam} verwijderen?`)) return;
    run("Verwijderen…", async () => {
      const { error } = await supabase.from("klanten").delete().eq("id", k.id);
      if (error) throw new Error(error.code === "23503" ? "Verwijder eerst alle dossiers van deze klant." : error.message);
      setGekozen(null); setDossiers([]); await laadKlanten();
    });
  };

  const addDossier = () => run("Dossier aanmaken…", async () => {
    const v = vehicles.find((x) => String(x.id) === autoId);
    if (!gekozen || !v) throw new Error("Kies eerst een auto.");
    const { error } = await supabase.from("dossiers").insert({
      klant_id: gekozen, vehicle_id: v.id, merk: v.brand, model: v.model, uitvoering: v.uitvoering, kleur: v.color,
      brandstof: v.fuel, km: v.km, eerste_registratie: v.registration, vin: v.vin, foto_urls: v.photo_urls ?? [], verkocht_op: datum || null,
    });
    if (error) throw new Error(error.message);
    setAutoId(""); await laadDossiers(gekozen);
    setMsg({ ok: true, text: `Dossier aangemaakt voor ${v.brand} ${v.model}. Voeg hieronder de documenten toe.` });
  });

  const upload = (d: Dossier, soort: string, files: File[]) => run("Uploaden…", async () => {
    let gelukt = 0;
    const fouten: string[] = [];
    for (const [i, file] of files.entries()) {
      setBusy(`Uploaden… (${i + 1} van ${files.length})`);
      try {
        if (!TOEGESTAAN.includes(file.type)) throw new Error("alleen pdf, jpg, png of webp");
        if (file.size > 20 * 1024 * 1024) throw new Error("groter dan 20 MB");
        const pad = `${d.id}/${soort}/${Date.now()}-${i}-${schoon(file.name)}`;
        const { error } = await supabase.storage.from(BUCKET).upload(pad, file, { contentType: file.type });
        if (error) throw new Error(error.message);
        const { error: e2 } = await supabase.from("dossier_documenten").insert({ dossier_id: d.id, soort, bestandsnaam: file.name, pad, grootte: file.size });
        if (e2) { await supabase.storage.from(BUCKET).remove([pad]); throw new Error(e2.message); }
        gelukt++;
      } catch (e) {
        fouten.push(`${file.name}: ${e instanceof Error ? e.message : "mislukt"}`);
      }
    }
    await laadDossiers(d.klant_id);
    setMsg({
      ok: fouten.length === 0,
      text: `${gelukt} van ${files.length} bestand(en) toegevoegd.${fouten.length ? ` Mislukt: ${fouten.join("; ")}` : ""}`,
    });
  });

  const delDoc = (d: Dossier, doc: Doc) => {
    if (!window.confirm(`${doc.bestandsnaam} verwijderen?`)) return;
    run("Verwijderen…", async () => {
      await supabase.storage.from(BUCKET).remove([doc.pad]);
      const { error } = await supabase.from("dossier_documenten").delete().eq("id", doc.id);
      if (error) throw new Error(error.message);
      await laadDossiers(d.klant_id);
    });
  };

  const archiveer = (d: Dossier) => run("Bijwerken…", async () => {
    const { error } = await supabase.from("dossiers").update({ gearchiveerd: !d.gearchiveerd }).eq("id", d.id);
    if (error) throw new Error(error.message);
    await laadDossiers(d.klant_id);
  });

  const delDossier = (d: Dossier) => {
    if (!window.confirm(`Dossier ${d.merk} ${d.model} en al zijn documenten definitief verwijderen? Liever archiveren als het afgerond is.`)) return;
    run("Verwijderen…", async () => {
      if (d.docs.length) await supabase.storage.from(BUCKET).remove(d.docs.map((x) => x.pad));
      const { error } = await supabase.from("dossiers").delete().eq("id", d.id);
      if (error) throw new Error(error.message);
      await laadDossiers(d.klant_id);
    });
  };

  if (toegang === "laden") return <div style={{ background: C.bg, minHeight: "100vh" }} />;
  if (toegang === "nee") return <div style={{ background: C.bg, minHeight: "100vh", color: C.body }} className="flex items-center justify-center">Geen toegang. <Link href="/" className="underline ml-2">Naar de website</Link></div>;

  return (
    <div style={{ background: C.bg, minHeight: "100vh", color: C.body }}>
      <div className="flex items-center justify-between px-6 md:px-10 py-4 border-b" style={{ borderColor: C.line }}>
        <span className="text-lg" style={{ color: C.text, fontWeight: 700 }}>CARONIX · Klanten &amp; dossiers</span>
        <div className="flex items-center gap-2">
          <Link href="/admin" style={{ ...btn(), display: "inline-block" }}>← Beheer</Link>
          <Link href="/" style={{ ...btn(), display: "inline-block" }}>Naar website →</Link>
        </div>
      </div>

      <div className="px-6 md:px-10 py-8 max-w-6xl mx-auto text-sm">
        {msg && <div className="mb-4 p-3 rounded" style={{ border: `1px solid ${msg.ok ? C.good : C.bad}`, color: msg.ok ? C.good : C.bad }}>{msg.text}</div>}
        {busy && <div className="mb-4 p-3 rounded" style={{ border: `1px solid ${C.line}`, color: C.text }}>{busy}</div>}

        <section className="mb-8 p-4 rounded" style={{ background: C.card, border: `1px solid ${C.line}` }}>
          <h2 style={{ color: C.text, fontWeight: 600 }} className="mb-3">Klanten</h2>
          <div className="flex flex-wrap gap-2 mb-4">
            {klanten.length === 0 && <span style={{ color: C.mute }}>Nog geen klanten.</span>}
            {klanten.map((k) => <button key={k.id} style={btn(k.id === gekozen)} disabled={!!busy} onClick={() => kies(k.id)}>{k.bedrijfsnaam}</button>)}
          </div>
          <div className="flex flex-wrap gap-2 items-center">
            <input style={inp} placeholder="Bedrijfsnaam" value={nieuwNaam} onChange={(e) => setNieuwNaam(e.target.value)} />
            <input style={inp} placeholder="E-mailadres (voor later)" value={nieuwMail} onChange={(e) => setNieuwMail(e.target.value)} />
            <button style={btn(true)} disabled={!!busy} onClick={addKlant}>+ Klant toevoegen</button>
          </div>
        </section>

        {klant && (
          <section>
            <div className="flex flex-wrap items-center gap-2 mb-4">
              <h2 style={{ color: C.text, fontWeight: 600 }} className="mr-auto">{klant.bedrijfsnaam}{klant.contact_email ? ` · ${klant.contact_email}` : ""}</h2>
              <Link href={`/klant?als=${klant.id}`} target="_blank" style={{ ...btn(true), display: "inline-block" }}>Bekijk als klant →</Link>
              <button style={btn(false, true)} disabled={!!busy} onClick={() => delKlant(klant)}>Klant verwijderen</button>
            </div>

            <div className="mb-6 p-4 rounded flex flex-wrap gap-2 items-center" style={{ background: C.card, border: `1px solid ${C.line}` }}>
              <span style={{ color: C.text }}>Nieuw dossier:</span>
              <select style={{ ...inp, background: C.bg, maxWidth: 360 }} value={autoId} onChange={(e) => setAutoId(e.target.value)}>
                <option value="">Kies een auto uit je voorraad…</option>
                {vehicles.map((v) => <option key={v.id} value={v.id}>{v.brand} {v.model} {v.uitvoering ?? ""} · nr. {v.voertuignummer}{v.status === "verkocht" ? " (verkocht)" : ""}</option>)}
              </select>
              <label style={{ color: C.mute }}>Gekocht op <input type="date" style={inp} value={datum} onChange={(e) => setDatum(e.target.value)} /></label>
              <button style={btn(true)} disabled={!!busy || !autoId} onClick={addDossier}>Dossier aanmaken</button>
            </div>

            {dossiers.length === 0 && <p style={{ color: C.mute }}>Nog geen dossiers voor deze klant.</p>}
            {dossiers.map((d) => (
              <div key={d.id} className="mb-5 rounded" style={{ background: C.card, border: `1px solid ${C.line}`, opacity: d.gearchiveerd ? 0.6 : 1 }}>
                <div className="flex flex-wrap items-center gap-2 p-4 border-b" style={{ borderColor: C.line }}>
                  <span className="mr-auto" style={{ color: C.text, fontWeight: 600 }}>
                    {d.merk} {d.model} <span style={{ color: C.mute, fontWeight: 400 }}>· {d.uitvoering} · {d.foto_urls?.length ?? 0} foto&apos;s{d.gearchiveerd ? " · gearchiveerd" : ""}</span>
                  </span>
                  <button style={btn()} disabled={!!busy} onClick={() => archiveer(d)}>{d.gearchiveerd ? "Terugzetten" : "Archiveren"}</button>
                  <button style={btn(false, true)} disabled={!!busy} onClick={() => delDossier(d)}>Dossier verwijderen</button>
                </div>
                {SOORTEN.map(([soort, label]) => {
                  const lijst = d.docs.filter((x) => x.soort === soort);
                  return (
                    <div key={soort} className="flex flex-wrap items-center gap-3 px-4 py-2 border-b last:border-b-0" style={{ borderColor: C.line }}>
                      <span style={{ width: 190, color: C.text }}>{label}</span>
                      <span className="mr-auto">
                        {lijst.length === 0 ? <span style={{ color: C.mute }}>ontbreekt</span> : lijst.map((x) => (
                          <span key={x.id} className="mr-3" style={{ color: C.good }}>
                            {x.bestandsnaam} <span style={{ color: C.mute }}>{fmtMB(x.grootte)}</span>{" "}
                            <button style={{ color: C.bad }} disabled={!!busy} onClick={() => delDoc(d, x)} aria-label={`${x.bestandsnaam} verwijderen`}>✕</button>
                          </span>
                        ))}
                      </span>
                      <input type="file" multiple accept={TOEGESTAAN.join(",")} disabled={!!busy} style={{ fontSize: 12 }}
                        onChange={(e) => { const fs = Array.from(e.target.files ?? []); if (fs.length) upload(d, soort, fs); e.target.value = ""; }} />
                    </div>
                  );
                })}
              </div>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
