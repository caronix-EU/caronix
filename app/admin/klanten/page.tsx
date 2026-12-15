"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";

type V = Record<string, string>;
type Klant = { id: string; bedrijfsnaam: string; contactpersoon: string | null; adres: string | null; postcode: string | null; woonplaats: string | null; land: string | null; telefoon: string | null; mobiel: string | null; contact_email: string | null; notities: string | null };
type Doc = { id: string; dossier_id: string; soort: string; bestandsnaam: string; pad: string; grootte: number | null };
type Foto = { id: string; dossier_id: string; pad: string; url?: string };
type Dossier = { id: string; klant_id: string; vehicle_id: number | null; merk: string | null; model: string | null; uitvoering: string | null; kleur: string | null; brandstof: string | null; km: number | null; eerste_registratie: string | null; vin: string | null; verkocht_op: string | null; gearchiveerd: boolean; foto_urls: string[] | null; aflever_naam: string | null; aflever_adres: string | null; aflever_postcode: string | null; aflever_plaats: string | null; aflever_land: string | null; aflever_contactpersoon: string | null; aflever_telefoon: string | null; aflever_opmerkingen: string | null; aflever_compleet: boolean; docs: Doc[]; fotos: Foto[] };
type Vehicle = { id: number; voertuignummer: number; brand: string | null; model: string | null; uitvoering: string | null; color: string | null; fuel: string | null; km: number | null; registration: string | null; vin: string | null; photo_urls: string[] | null; status: string };

const BUCKET = "dossier-documenten";
const SOORTEN: [string, string][] = [["factuur", "Verkoopfactuur"], ["transport", "Transportfactuur"], ["cmr", "CMR"], ["kenteken", "Kopie kentekenpapieren"], ["betaling", "Betaalbevestiging"], ["diversen", "Overige documenten"]];
const DOC_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
const FOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const C = { bg: "#08090B", card: "#0E1013", text: "#F2F3F4", mute: "#8A929C", body: "#B7BEC7", line: "#1E2126", accent: "#4C8DF6", bad: "#E5484D", good: "#30A46C" };

const KLANT_VELDEN: { k: string; l: string; t?: string; breed?: boolean }[] = [
  { k: "bedrijfsnaam", l: "Bedrijfsnaam *" }, { k: "contactpersoon", l: "Contactpersoon" }, { k: "contact_email", l: "E-mailadres", t: "email" },
  { k: "adres", l: "Adres" }, { k: "postcode", l: "Postcode" }, { k: "woonplaats", l: "Woonplaats" },
  { k: "land", l: "Land" }, { k: "telefoon", l: "Telefoonnummer", t: "tel" }, { k: "mobiel", l: "Mobielnummer", t: "tel" },
  { k: "notities", l: "Notities (alleen voor jou)", breed: true },
];
const DOSSIER_VELDEN: { k: string; l: string; t?: string }[] = [
  { k: "merk", l: "Merk *" }, { k: "model", l: "Model *" }, { k: "uitvoering", l: "Uitvoering" },
  { k: "kleur", l: "Kleur" }, { k: "brandstof", l: "Brandstof" }, { k: "km", l: "Kilometerstand", t: "number" },
  { k: "eerste_registratie", l: "1e registratie", t: "date" }, { k: "vin", l: "Chassisnummer" }, { k: "verkocht_op", l: "Koopdatum", t: "date" },
];
const AFLEVER_VELDEN: { k: string; l: string; t?: string; breed?: boolean }[] = [
  { k: "naam", l: "Naam of bedrijf *" }, { k: "adres", l: "Adres *" }, { k: "postcode", l: "Postcode *" },
  { k: "plaats", l: "Plaats *" }, { k: "land", l: "Land *" }, { k: "contactpersoon", l: "Contactpersoon op locatie" },
  { k: "telefoon", l: "Telefoon op locatie", t: "tel" },
  { k: "opmerkingen", l: "Opmerkingen voor het transport (openingstijden, laadperron, vooraf bellen)", breed: true },
];
const AFL_VERPLICHT = ["naam", "adres", "postcode", "plaats", "land"];
const vandaag = () => new Date().toISOString().slice(0, 10);
const LEEG_KLANT: V = { bedrijfsnaam: "", contactpersoon: "", contact_email: "", adres: "", postcode: "", woonplaats: "", land: "Nederland", telefoon: "", mobiel: "", notities: "" };
const leegDossier = (): V => ({ merk: "", model: "", uitvoering: "", kleur: "", brandstof: "", km: "", eerste_registratie: "", vin: "", verkocht_op: vandaag() });

const btn = (primary = false, danger = false): React.CSSProperties => ({
  padding: "6px 12px", borderRadius: 6, fontSize: 13, cursor: "pointer",
  border: `1px solid ${danger ? C.bad : primary ? C.accent : C.line}`,
  background: primary ? C.accent : "transparent", color: primary ? "#fff" : danger ? C.bad : C.text,
});
const inp: React.CSSProperties = { background: "transparent", border: `1px solid ${C.line}`, borderRadius: 6, padding: "6px 10px", color: C.text, fontSize: 13, width: "100%" };
const schoon = (n: string) => n.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80);
const fmtMB = (b: number | null) => (b ? `${(b / 1024 / 1024).toFixed(1)} MB` : "");
const leeg = (v: string | null | undefined) => (v ?? "");
const nul = (v: string) => (v.trim() === "" ? null : v.trim());

/** Verkleint een foto in de browser (max 1600 px, jpg), zodat de opslag niet vol loopt. */
async function verkleinFoto(file: File, max = 1600): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const schaal = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * schaal);
  canvas.height = Math.round(bmp.height * schaal);
  canvas.getContext("2d")?.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("verkleinen mislukt"))), "image/jpeg", 0.8));
}

function Velden({ velden, waarde, onChange }: { velden: { k: string; l: string; t?: string; breed?: boolean }[]; waarde: V; onChange: (k: string, v: string) => void }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
      {velden.map((f) => (
        <label key={f.k} className={f.breed ? "sm:col-span-2 lg:col-span-3" : ""} style={{ color: C.mute, fontSize: 12 }}>
          {f.l}
          <input type={f.t ?? "text"} style={{ ...inp, marginTop: 4 }} value={waarde[f.k] ?? ""} onChange={(e) => onChange(f.k, e.target.value)} />
        </label>
      ))}
    </div>
  );
}

async function accessToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? "";
}

export default function KlantenBeheer() {
  const router = useRouter();
  const [toegang, setToegang] = useState<"laden" | "ja" | "nee">("laden");
  const [klanten, setKlanten] = useState<Klant[]>([]);
  const [gekozen, setGekozen] = useState<string | null>(null);
  const [dossiers, setDossiers] = useState<Dossier[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [kModus, setKModus] = useState<"nieuw" | "wijzig" | null>(null);
  const [kForm, setKForm] = useState<V>(LEEG_KLANT);
  const [dModus, setDModus] = useState<"voorraad" | "handmatig">("voorraad");
  const [autoId, setAutoId] = useState("");
  const [datum, setDatum] = useState(vandaag());
  const [hForm, setHForm] = useState<V>(leegDossier());
  const [bewerkId, setBewerkId] = useState<string | null>(null);
  const [bForm, setBForm] = useState<V>(leegDossier());
  const [aflId, setAflId] = useState<string | null>(null);
  const [aForm, setAForm] = useState<V>({});
  const [logins, setLogins] = useState<{ userId: string; email: string }[]>([]);
  const [toegangMail, setToegangMail] = useState("");

  const run = useCallback(async (label: string, fn: () => Promise<void>) => {
    setBusy(label); setMsg(null);
    try { await fn(); } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : "Er ging iets mis." }); }
    finally { setBusy(null); }
  }, []);

  const laadKlanten = useCallback(async () => {
    const { data, error } = await supabase.from("klanten").select("*").order("bedrijfsnaam");
    if (error) throw new Error(error.message);
    setKlanten((data ?? []) as Klant[]);
  }, []);

  const laadDossiers = useCallback(async (klantId: string) => {
    const { data: d, error } = await supabase.from("dossiers")
      .select("id, klant_id, vehicle_id, merk, model, uitvoering, kleur, brandstof, km, eerste_registratie, vin, verkocht_op, gearchiveerd, foto_urls, aflever_naam, aflever_adres, aflever_postcode, aflever_plaats, aflever_land, aflever_contactpersoon, aflever_telefoon, aflever_opmerkingen, aflever_compleet")
      .eq("klant_id", klantId).order("aangemaakt_op", { ascending: false });
    if (error) throw new Error(error.message);
    const ids = (d ?? []).map((x) => x.id);
    let docs: Doc[] = [];
    let fotos: Foto[] = [];
    if (ids.length) {
      const { data: dd } = await supabase.from("dossier_documenten").select("id, dossier_id, soort, bestandsnaam, pad, grootte").in("dossier_id", ids).order("geupload_op");
      docs = (dd ?? []) as Doc[];
      // Foto's in delen ophalen: Supabase geeft maximaal 1000 rijen per opvraag.
      for (let from = 0; ; from += 1000) {
        const { data: ff } = await supabase.from("dossier_fotos").select("id, dossier_id, pad").in("dossier_id", ids).order("volgorde").order("id").range(from, from + 999);
        fotos.push(...((ff ?? []) as Foto[]));
        if (!ff || ff.length < 1000) break;
      }
      if (fotos.length) {
        const { data: signed } = await supabase.storage.from(BUCKET).createSignedUrls(fotos.map((f) => f.pad), 3600);
        const perPad = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
        fotos = fotos.map((f) => ({ ...f, url: perPad.get(f.pad) ?? undefined }));
      }
    }
    setDossiers((d ?? []).map((x) => ({
      ...(x as Omit<Dossier, "docs" | "fotos">),
      docs: docs.filter((y) => y.dossier_id === x.id),
      fotos: fotos.filter((y) => y.dossier_id === x.id),
    })));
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

  const klant = klanten.find((k) => k.id === gekozen) ?? null;
  const laadToegang = async (klantId: string) => {
    const res = await fetch(`/api/admin/klanten/${klantId}/toegang`, { headers: { Authorization: `Bearer ${await accessToken()}` } });
    setLogins(res.ok ? await res.json() : []);
  };
  const kies = (id: string) => run("Laden…", async () => {
    setGekozen(id); setKModus(null); setBewerkId(null);
    setToegangMail(klanten.find((k) => k.id === id)?.contact_email ?? "");
    await Promise.all([laadDossiers(id), laadToegang(id)]);
  });

  const geefToegang = () => run("Toegang geven…", async () => {
    if (!gekozen) return;
    const res = await fetch(`/api/admin/klanten/${gekozen}/toegang`, {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${await accessToken()}` }, body: JSON.stringify({ email: toegangMail }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || `Fout ${res.status}`);
    await laadToegang(gekozen);
    setMsg({ ok: true, text: `Toegang gegeven aan ${json.email}. Er is geen e-mail verstuurd; de klant kan inloggen via /klant/inloggen.` });
  });
  const trekToegangIn = (t: { userId: string; email: string }) => {
    if (!gekozen || !window.confirm(`Toegang van ${t.email} intrekken? Deze persoon kan dan niet meer inloggen.`)) return;
    run("Intrekken…", async () => {
      const res = await fetch(`/api/admin/klanten/${gekozen}/toegang`, {
        method: "DELETE", headers: { "Content-Type": "application/json", Authorization: `Bearer ${await accessToken()}` }, body: JSON.stringify({ userId: t.userId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Fout ${res.status}`);
      await laadToegang(gekozen);
      setMsg({ ok: true, text: "Toegang ingetrokken." });
    });
  };

  // ---------- klant ----------
  const startNieuweKlant = () => { setKForm(LEEG_KLANT); setKModus("nieuw"); };
  const startWijzigKlant = (k: Klant) => {
    setKForm({ bedrijfsnaam: leeg(k.bedrijfsnaam), contactpersoon: leeg(k.contactpersoon), contact_email: leeg(k.contact_email), adres: leeg(k.adres), postcode: leeg(k.postcode), woonplaats: leeg(k.woonplaats), land: leeg(k.land), telefoon: leeg(k.telefoon), mobiel: leeg(k.mobiel), notities: leeg(k.notities) });
    setKModus("wijzig");
  };
  const saveKlant = () => run("Opslaan…", async () => {
    if (!kForm.bedrijfsnaam.trim()) throw new Error("Vul een bedrijfsnaam in.");
    const rij = { bedrijfsnaam: kForm.bedrijfsnaam.trim(), contactpersoon: nul(kForm.contactpersoon), contact_email: nul(kForm.contact_email), adres: nul(kForm.adres), postcode: nul(kForm.postcode), woonplaats: nul(kForm.woonplaats), land: nul(kForm.land), telefoon: nul(kForm.telefoon), mobiel: nul(kForm.mobiel), notities: nul(kForm.notities) };
    if (kModus === "nieuw") {
      const { data, error } = await supabase.from("klanten").insert(rij).select("id").single();
      if (error) throw new Error(error.message);
      await laadKlanten(); setGekozen(data.id); setDossiers([]);
      setMsg({ ok: true, text: "Klant aangemaakt. De klant heeft nog geen toegang en merkt hier niets van." });
    } else if (gekozen) {
      const { data, error } = await supabase.from("klanten").update(rij).eq("id", gekozen).select("id");
      if (error) throw new Error(error.message);
      if (!data?.length) throw new Error("Wijzigen niet toegestaan.");
      await laadKlanten();
      setMsg({ ok: true, text: "Klantgegevens opgeslagen." });
    }
    setKModus(null);
  });
  const delKlant = (k: Klant) => {
    if (!window.confirm(`${k.bedrijfsnaam} verwijderen?`)) return;
    run("Verwijderen…", async () => {
      const { error } = await supabase.from("klanten").delete().eq("id", k.id);
      if (error) throw new Error(error.code === "23503" ? "Verwijder eerst alle dossiers van deze klant." : error.message);
      // De koppeling is nu weg; ruim ook de losse inlog op.
      for (const t of logins) {
        await fetch(`/api/admin/klanten/${k.id}/toegang`, { method: "DELETE", headers: { "Content-Type": "application/json", Authorization: `Bearer ${await accessToken()}` }, body: JSON.stringify({ userId: t.userId }) });
      }
      setGekozen(null); setDossiers([]); setLogins([]); await laadKlanten();
    });
  };

  // ---------- dossier ----------
  const addVoorraadDossier = () => run("Dossier aanmaken…", async () => {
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

  const dossierRij = (f: V) => ({
    merk: nul(f.merk), model: nul(f.model), uitvoering: nul(f.uitvoering), kleur: nul(f.kleur), brandstof: nul(f.brandstof),
    km: f.km.trim() === "" ? null : Number(f.km), eerste_registratie: nul(f.eerste_registratie), vin: nul(f.vin), verkocht_op: nul(f.verkocht_op),
  });
  const checkDossier = (f: V) => {
    if (!f.merk.trim() || !f.model.trim()) throw new Error("Vul minimaal merk en model in.");
    if (f.km.trim() !== "" && (!Number.isFinite(Number(f.km)) || Number(f.km) < 0)) throw new Error("De kilometerstand moet een getal zijn.");
  };

  const addHandmatig = () => run("Dossier aanmaken…", async () => {
    if (!gekozen) return;
    checkDossier(hForm);
    const { error } = await supabase.from("dossiers").insert({ klant_id: gekozen, vehicle_id: null, foto_urls: [], ...dossierRij(hForm) });
    if (error) throw new Error(error.message);
    setHForm(leegDossier()); await laadDossiers(gekozen);
    setMsg({ ok: true, text: "Dossier aangemaakt. Voeg hieronder foto's en documenten toe." });
  });

  const startBewerk = (d: Dossier) => {
    setBewerkId(d.id);
    setBForm({ merk: leeg(d.merk), model: leeg(d.model), uitvoering: leeg(d.uitvoering), kleur: leeg(d.kleur), brandstof: leeg(d.brandstof), km: d.km == null ? "" : String(d.km), eerste_registratie: leeg(d.eerste_registratie).slice(0, 10), vin: leeg(d.vin), verkocht_op: leeg(d.verkocht_op).slice(0, 10) });
  };
  const saveBewerk = (d: Dossier) => run("Opslaan…", async () => {
    checkDossier(bForm);
    const { data, error } = await supabase.from("dossiers").update(dossierRij(bForm)).eq("id", d.id).select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("Wijzigen niet toegestaan.");
    setBewerkId(null); await laadDossiers(d.klant_id);
    setMsg({ ok: true, text: "Dossier opgeslagen." });
  });

  // ---------- afleveradres ----------
  const aflVan = (d: Dossier): V => ({
    naam: leeg(d.aflever_naam), adres: leeg(d.aflever_adres), postcode: leeg(d.aflever_postcode), plaats: leeg(d.aflever_plaats),
    land: leeg(d.aflever_land) || "Nederland", contactpersoon: leeg(d.aflever_contactpersoon), telefoon: leeg(d.aflever_telefoon), opmerkingen: leeg(d.aflever_opmerkingen),
  });
  const startAfl = (d: Dossier) => { setAflId(d.id); setAForm(aflVan(d)); };
  const adresVanKlant = () => {
    if (!klant) return;
    setAForm((f) => ({ ...f, naam: leeg(klant.bedrijfsnaam), adres: leeg(klant.adres), postcode: leeg(klant.postcode), plaats: leeg(klant.woonplaats), land: leeg(klant.land) || "Nederland", contactpersoon: leeg(klant.contactpersoon), telefoon: leeg(klant.mobiel) || leeg(klant.telefoon) }));
  };
  // Eerder gebruikte afleveradressen van deze klant (elk adres een keer)
  const eerdereAdressen = (huidig: Dossier) => {
    const uniek = new Map<string, Dossier>();
    for (const x of dossiers) {
      if (x.id === huidig.id || !x.aflever_compleet) continue;
      const sleutel = [x.aflever_naam, x.aflever_adres, x.aflever_postcode, x.aflever_plaats, x.aflever_land].map((v) => leeg(v).trim().toLowerCase()).join("|");
      if (!uniek.has(sleutel)) uniek.set(sleutel, x);
    }
    return [...uniek.entries()].map(([sleutel, x]) => ({ sleutel, x, label: `${leeg(x.aflever_naam)}, ${leeg(x.aflever_adres)}, ${leeg(x.aflever_plaats)}` }));
  };
  const kiesEerder = (huidig: Dossier, sleutel: string) => {
    const gevonden = eerdereAdressen(huidig).find((e) => e.sleutel === sleutel);
    if (gevonden) setAForm(aflVan(gevonden.x));
  };
  const saveAfl = (d: Dossier) => run("Opslaan…", async () => {
    const { data, error } = await supabase.from("dossiers").update({
      aflever_naam: nul(aForm.naam), aflever_adres: nul(aForm.adres), aflever_postcode: nul(aForm.postcode), aflever_plaats: nul(aForm.plaats),
      aflever_land: nul(aForm.land), aflever_contactpersoon: nul(aForm.contactpersoon), aflever_telefoon: nul(aForm.telefoon), aflever_opmerkingen: nul(aForm.opmerkingen),
    }).eq("id", d.id).select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("Wijzigen niet toegestaan.");
    const compleet = AFL_VERPLICHT.every((k) => (aForm[k] ?? "").trim() !== "");
    setAflId(null); await laadDossiers(d.klant_id);
    setMsg(compleet ? { ok: true, text: "Afleveradres opgeslagen." } : { ok: false, text: "Opgeslagen, maar het adres is nog niet compleet (naam, adres, postcode, plaats en land zijn verplicht). De status blijft 'nog door te geven'." });
  });

  const archiveer = (d: Dossier) => run("Bijwerken…", async () => {
    const { error } = await supabase.from("dossiers").update({ gearchiveerd: !d.gearchiveerd }).eq("id", d.id);
    if (error) throw new Error(error.message);
    await laadDossiers(d.klant_id);
  });
  const delDossier = (d: Dossier) => {
    if (!window.confirm(`Dossier ${d.merk} ${d.model} met al zijn documenten en eigen foto's definitief verwijderen? Liever archiveren als het afgerond is.`)) return;
    run("Verwijderen…", async () => {
      const paden = [...d.docs.map((x) => x.pad), ...d.fotos.map((x) => x.pad)];
      if (paden.length) await supabase.storage.from(BUCKET).remove(paden);
      const { error } = await supabase.from("dossiers").delete().eq("id", d.id);
      if (error) throw new Error(error.message);
      await laadDossiers(d.klant_id);
    });
  };

  // ---------- documenten ----------
  const upload = (d: Dossier, soort: string, files: File[]) => run("Uploaden…", async () => {
    let gelukt = 0;
    const fouten: string[] = [];
    for (const [i, file] of files.entries()) {
      setBusy(`Uploaden… (${i + 1} van ${files.length})`);
      try {
        if (!DOC_TYPES.includes(file.type)) throw new Error("alleen pdf, jpg, png of webp");
        if (file.size > 20 * 1024 * 1024) throw new Error("groter dan 20 MB");
        const pad = `${d.id}/${soort}/${Date.now()}-${i}-${schoon(file.name)}`;
        const { error } = await supabase.storage.from(BUCKET).upload(pad, file, { contentType: file.type });
        if (error) throw new Error(error.message);
        const { error: e2 } = await supabase.from("dossier_documenten").insert({ dossier_id: d.id, soort, bestandsnaam: file.name, pad, grootte: file.size });
        if (e2) { await supabase.storage.from(BUCKET).remove([pad]); throw new Error(e2.message); }
        gelukt++;
      } catch (e) { fouten.push(`${file.name}: ${e instanceof Error ? e.message : "mislukt"}`); }
    }
    await laadDossiers(d.klant_id);
    setMsg({ ok: fouten.length === 0, text: `${gelukt} van ${files.length} bestand(en) toegevoegd.${fouten.length ? ` Mislukt: ${fouten.join("; ")}` : ""}` });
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

  // ---------- eigen foto's ----------
  const uploadFotos = (d: Dossier, files: File[]) => run("Foto's uploaden…", async () => {
    let gelukt = 0;
    const fouten: string[] = [];
    const start = d.fotos.length;
    for (const [i, file] of files.entries()) {
      setBusy(`Foto's uploaden… (${i + 1} van ${files.length})`);
      try {
        if (!FOTO_TYPES.includes(file.type)) throw new Error(file.type === "image/heic" || /\.hei[cf]$/i.test(file.name) ? "HEIC wordt niet ondersteund, zet de foto eerst om naar jpg" : "alleen jpg, png of webp");
        const klein = await verkleinFoto(file);
        const pad = `${d.id}/fotos/${Date.now()}-${i}.jpg`;
        const { error } = await supabase.storage.from(BUCKET).upload(pad, klein, { contentType: "image/jpeg" });
        if (error) throw new Error(error.message);
        const { error: e2 } = await supabase.from("dossier_fotos").insert({ dossier_id: d.id, pad, volgorde: start + i });
        if (e2) { await supabase.storage.from(BUCKET).remove([pad]); throw new Error(e2.message); }
        gelukt++;
      } catch (e) { fouten.push(`${file.name}: ${e instanceof Error ? e.message : "mislukt"}`); }
    }
    await laadDossiers(d.klant_id);
    setMsg({ ok: fouten.length === 0, text: `${gelukt} van ${files.length} foto('s) toegevoegd.${fouten.length ? ` Mislukt: ${fouten.join("; ")}` : ""}` });
  });
  const delFoto = (d: Dossier, f: Foto) => run("Verwijderen…", async () => {
    await supabase.storage.from(BUCKET).remove([f.pad]);
    const { error } = await supabase.from("dossier_fotos").delete().eq("id", f.id);
    if (error) throw new Error(error.message);
    await laadDossiers(d.klant_id);
  });

  if (toegang === "laden") return <div style={{ background: C.bg, minHeight: "100vh" }} />;
  if (toegang === "nee") return <div style={{ background: C.bg, minHeight: "100vh", color: C.body }} className="flex items-center justify-center">Geen toegang. <Link href="/" className="underline ml-2">Naar de website</Link></div>;

  const adresRegel = klant ? [klant.adres, [klant.postcode, klant.woonplaats].filter(Boolean).join(" "), klant.land].filter(Boolean).join(", ") : "";
  const contactRegel = klant ? [klant.contactpersoon, klant.telefoon && `tel. ${klant.telefoon}`, klant.mobiel && `mob. ${klant.mobiel}`, klant.contact_email].filter(Boolean).join(" · ") : "";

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

        <section className="mb-6 p-4 rounded" style={{ background: C.card, border: `1px solid ${C.line}` }}>
          <h2 style={{ color: C.text, fontWeight: 600 }} className="mb-3">Klanten</h2>
          <div className="flex flex-wrap gap-2">
            {klanten.length === 0 && <span style={{ color: C.mute }}>Nog geen klanten.</span>}
            {klanten.map((k) => <button key={k.id} style={btn(k.id === gekozen)} disabled={!!busy} onClick={() => kies(k.id)}>{k.bedrijfsnaam}</button>)}
            <button style={btn(kModus === "nieuw")} disabled={!!busy} onClick={startNieuweKlant}>+ Nieuwe klant</button>
          </div>
        </section>

        {kModus && (
          <section className="mb-6 p-4 rounded" style={{ background: C.card, border: `1px solid ${C.line}` }}>
            <h2 style={{ color: C.text, fontWeight: 600 }} className="mb-3">{kModus === "nieuw" ? "Nieuwe klant" : "Klantgegevens wijzigen"}</h2>
            <Velden velden={KLANT_VELDEN} waarde={kForm} onChange={(k, v) => setKForm((f) => ({ ...f, [k]: v }))} />
            <div className="flex gap-2 mt-4">
              <button style={btn(true)} disabled={!!busy} onClick={saveKlant}>Opslaan</button>
              <button style={btn()} disabled={!!busy} onClick={() => setKModus(null)}>Annuleren</button>
            </div>
          </section>
        )}

        {klant && (
          <section>
            <div className="mb-4 flex flex-wrap items-start gap-2">
              <div className="mr-auto">
                <h2 style={{ color: C.text, fontWeight: 600, fontSize: 16 }}>{klant.bedrijfsnaam}</h2>
                {adresRegel && <div style={{ color: C.mute }}>{adresRegel}</div>}
                {contactRegel && <div style={{ color: C.mute }}>{contactRegel}</div>}
                {klant.notities && <div className="mt-1" style={{ color: C.mute }}>Notitie: {klant.notities}</div>}
                {dossiers.filter((x) => !x.gearchiveerd && !x.aflever_compleet).length > 0 && (
                  <div className="mt-1" style={{ color: "#E8A33D" }}>
                    {dossiers.filter((x) => !x.gearchiveerd && !x.aflever_compleet).length} dossier(s) wachten op een afleveradres
                  </div>
                )}
              </div>
              <Link href={`/klant?als=${klant.id}`} target="_blank" style={{ ...btn(true), display: "inline-block" }}>Bekijk als klant →</Link>
              <button style={btn()} disabled={!!busy} onClick={() => startWijzigKlant(klant)}>Klant wijzigen</button>
              <button style={btn(false, true)} disabled={!!busy} onClick={() => delKlant(klant)}>Klant verwijderen</button>
            </div>

            <div className="mb-4 p-4 rounded" style={{ background: C.card, border: `1px solid ${C.line}` }}>
              <div style={{ color: C.text, fontWeight: 600 }} className="mb-2">Toegang tot het klantdossier</div>
              {logins.length === 0 ? (
                <>
                  <div className="flex flex-wrap gap-2 items-center">
                    <input style={{ ...inp, maxWidth: 320 }} type="email" placeholder="E-mailadres van de klant" value={toegangMail} onChange={(e) => setToegangMail(e.target.value)} />
                    <button style={btn(true)} disabled={!!busy || !toegangMail.trim()} onClick={geefToegang}>Toegang geven</button>
                  </div>
                  <p className="mt-2" style={{ color: C.mute }}>
                    Daarna kan de klant inloggen met een code per e-mail op <b>caronix.nl/klant/inloggen</b>. Er wordt geen uitnodiging verstuurd; de klant merkt niets tot jij hem de link geeft. Nu: één inlog per bedrijf.
                  </p>
                </>
              ) : (
                logins.map((t) => (
                  <div key={t.userId} className="flex flex-wrap items-center gap-3">
                    <span style={{ color: C.good }}>● {t.email}</span>
                    <span style={{ color: C.mute }}>kan inloggen op /klant/inloggen</span>
                    <button style={btn(false, true)} disabled={!!busy} onClick={() => trekToegangIn(t)}>Toegang intrekken</button>
                  </div>
                ))
              )}
            </div>

            <div className="mb-6 p-4 rounded" style={{ background: C.card, border: `1px solid ${C.line}` }}>
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <span style={{ color: C.text, fontWeight: 600 }} className="mr-3">Nieuw dossier</span>
                <button style={btn(dModus === "voorraad")} onClick={() => setDModus("voorraad")}>Auto uit mijn voorraad</button>
                <button style={btn(dModus === "handmatig")} onClick={() => setDModus("handmatig")}>Andere auto (handmatig)</button>
              </div>
              {dModus === "voorraad" ? (
                <div className="flex flex-wrap gap-2 items-center">
                  <select style={{ ...inp, background: C.bg, maxWidth: 380, width: "auto" }} value={autoId} onChange={(e) => setAutoId(e.target.value)}>
                    <option value="">Kies een auto uit je voorraad…</option>
                    {vehicles.map((v) => <option key={v.id} value={v.id}>{v.brand} {v.model} {v.uitvoering ?? ""} · nr. {v.voertuignummer}{v.status === "verkocht" ? " (verkocht)" : ""}</option>)}
                  </select>
                  <label style={{ color: C.mute }}>Gekocht op <input type="date" style={{ ...inp, width: "auto" }} value={datum} onChange={(e) => setDatum(e.target.value)} /></label>
                  <button style={btn(true)} disabled={!!busy || !autoId} onClick={addVoorraadDossier}>Dossier aanmaken</button>
                </div>
              ) : (
                <>
                  <Velden velden={DOSSIER_VELDEN} waarde={hForm} onChange={(k, v) => setHForm((f) => ({ ...f, [k]: v }))} />
                  <p className="mt-3" style={{ color: C.mute }}>Foto&apos;s en documenten voeg je toe zodra het dossier is aangemaakt.</p>
                  <button style={{ ...btn(true), marginTop: 8 }} disabled={!!busy} onClick={addHandmatig}>Dossier aanmaken</button>
                </>
              )}
            </div>

            {dossiers.length === 0 && <p style={{ color: C.mute }}>Nog geen dossiers voor deze klant.</p>}
            {dossiers.map((d) => (
              <div key={d.id} className="mb-5 rounded" style={{ background: C.card, border: `1px solid ${C.line}`, opacity: d.gearchiveerd ? 0.6 : 1 }}>
                <div className="flex flex-wrap items-center gap-2 p-4 border-b" style={{ borderColor: C.line }}>
                  <span className="mr-auto" style={{ color: C.text, fontWeight: 600 }}>
                    {d.merk} {d.model}{" "}
                    <span style={{ color: C.mute, fontWeight: 400 }}>
                      · {d.uitvoering}{d.verkocht_op ? ` · gekocht ${d.verkocht_op.split("-").reverse().join("-")}` : ""}{d.vehicle_id ? "" : " · handmatig"}{d.gearchiveerd ? " · gearchiveerd" : ""}
                    </span>
                    {!d.aflever_compleet && <span style={{ color: "#E8A33D", fontWeight: 400, marginLeft: 8 }}>· Afleveradres nog door te geven</span>}
                  </span>
                  <button style={btn(bewerkId === d.id)} disabled={!!busy} onClick={() => (bewerkId === d.id ? setBewerkId(null) : startBewerk(d))}>Wijzigen</button>
                  <button style={btn()} disabled={!!busy} onClick={() => archiveer(d)}>{d.gearchiveerd ? "Terugzetten" : "Archiveren"}</button>
                  <button style={btn(false, true)} disabled={!!busy} onClick={() => delDossier(d)}>Dossier verwijderen</button>
                </div>

                <div className="px-4 py-3 border-b" style={{ borderColor: C.line }}>
                  <div className="flex flex-wrap items-center gap-3">
                    <span style={{ width: 190, color: C.text }}>Afleveradres</span>
                    <span className="mr-auto">
                      {d.aflever_compleet ? (
                        <span style={{ color: C.good }}>
                          {[d.aflever_naam, d.aflever_adres, [d.aflever_postcode, d.aflever_plaats].filter(Boolean).join(" "), d.aflever_land].filter(Boolean).join(", ")}
                          {(d.aflever_contactpersoon || d.aflever_telefoon) && <span style={{ color: C.mute }}> · {[d.aflever_contactpersoon, d.aflever_telefoon].filter(Boolean).join(" ")}</span>}
                        </span>
                      ) : (
                        <span style={{ color: "#E8A33D" }}>
                          Nog door te geven{[d.aflever_naam, d.aflever_adres, d.aflever_postcode, d.aflever_plaats].some((v) => leeg(v).trim()) ? " (onvolledig ingevuld)" : ""}
                        </span>
                      )}
                    </span>
                    <button style={btn(aflId === d.id)} disabled={!!busy} onClick={() => (aflId === d.id ? setAflId(null) : startAfl(d))}>{d.aflever_compleet ? "Wijzigen" : "Invullen"}</button>
                  </div>
                  {aflId === d.id && (
                    <div className="mt-3">
                      <div className="flex flex-wrap items-center gap-2 mb-3">
                        <button style={btn()} onClick={adresVanKlant}>Gebruik adres van de klant</button>
                        {eerdereAdressen(d).length > 0 && (
                          <select style={{ ...inp, background: C.bg, width: "auto", maxWidth: 380 }} defaultValue="" onChange={(e) => e.target.value && kiesEerder(d, e.target.value)}>
                            <option value="">Eerder gebruikt voor deze klant…</option>
                            {eerdereAdressen(d).map((e) => <option key={e.sleutel} value={e.sleutel}>{e.label}</option>)}
                          </select>
                        )}
                      </div>
                      <Velden velden={AFLEVER_VELDEN} waarde={aForm} onChange={(k, v) => setAForm((f) => ({ ...f, [k]: v }))} />
                      <div className="flex gap-2 mt-3">
                        <button style={btn(true)} disabled={!!busy} onClick={() => saveAfl(d)}>Opslaan</button>
                        <button style={btn()} disabled={!!busy} onClick={() => setAflId(null)}>Annuleren</button>
                      </div>
                    </div>
                  )}
                </div>

                {bewerkId === d.id && (
                  <div className="p-4 border-b" style={{ borderColor: C.line }}>
                    <Velden velden={DOSSIER_VELDEN} waarde={bForm} onChange={(k, v) => setBForm((f) => ({ ...f, [k]: v }))} />
                    {d.vehicle_id && <p className="mt-2" style={{ color: C.mute }}>Let op: dit wijzigt alleen het dossier, niet de auto in je voorraad.</p>}
                    <div className="flex gap-2 mt-3">
                      <button style={btn(true)} disabled={!!busy} onClick={() => saveBewerk(d)}>Opslaan</button>
                      <button style={btn()} disabled={!!busy} onClick={() => setBewerkId(null)}>Annuleren</button>
                    </div>
                  </div>
                )}

                {SOORTEN.map(([soort, label]) => {
                  const lijst = d.docs.filter((x) => x.soort === soort);
                  return (
                    <div key={soort} className="flex flex-wrap items-center gap-3 px-4 py-2 border-b" style={{ borderColor: C.line }}>
                      <span style={{ width: 190, color: C.text }}>{label}</span>
                      <span className="mr-auto">
                        {lijst.length === 0 ? <span style={{ color: C.mute }}>ontbreekt</span> : lijst.map((x) => (
                          <span key={x.id} className="mr-3" style={{ color: C.good }}>
                            {x.bestandsnaam} <span style={{ color: C.mute }}>{fmtMB(x.grootte)}</span>{" "}
                            <button style={{ color: C.bad }} disabled={!!busy} onClick={() => delDoc(d, x)} aria-label={`${x.bestandsnaam} verwijderen`}>✕</button>
                          </span>
                        ))}
                      </span>
                      <input type="file" multiple accept={DOC_TYPES.join(",")} disabled={!!busy} style={{ fontSize: 12 }}
                        onChange={(e) => { const fs = Array.from(e.target.files ?? []); if (fs.length) upload(d, soort, fs); e.target.value = ""; }} />
                    </div>
                  );
                })}

                <div className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-3 mb-2">
                    <span style={{ width: 190, color: C.text }}>Foto&apos;s</span>
                    <span className="mr-auto" style={{ color: C.mute }}>{(d.foto_urls?.length ?? 0) > 0 ? `${d.foto_urls?.length} uit je voorraad · ` : ""}{d.fotos.length} eigen foto&apos;s</span>
                    <input type="file" multiple accept={FOTO_TYPES.join(",")} disabled={!!busy} style={{ fontSize: 12 }}
                      onChange={(e) => { const fs = Array.from(e.target.files ?? []); if (fs.length) uploadFotos(d, fs); e.target.value = ""; }} />
                  </div>
                  {d.fotos.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {d.fotos.map((f) => (
                        <div key={f.id} style={{ position: "relative" }}>
                          {f.url
                            // eslint-disable-next-line @next/next/no-img-element
                            ? <img src={f.url} alt="" loading="lazy" style={{ width: 96, height: 64, objectFit: "cover", borderRadius: 4 }} />
                            : <div style={{ width: 96, height: 64, background: "#12151A", borderRadius: 4 }} />}
                          <button onClick={() => delFoto(d, f)} disabled={!!busy} aria-label="Foto verwijderen"
                            style={{ position: "absolute", top: 2, right: 2, background: "#000A", color: C.bad, borderRadius: 4, padding: "0 5px", fontSize: 12 }}>✕</button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
