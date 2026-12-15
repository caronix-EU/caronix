"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { maakSlug } from "@/lib/voertuigSlug";

type Offer = { id: string; code: string; title: string | null; offer_date: string | null; source_file: string | null; created_at: string; cars: number; photos_done: number };
type Car = { id: string; nr: number; merk: string; model: string; variant: string | null; km: number | null; price: number | null; vin: string | null; photos_status: string; photos_error: string | null; photo_count: number; dropbox_url: string | null; vehicle_id: number | null };
type Vehicle = { id: number; voertuignummer: number; brand: string | null; model: string | null; uitvoering: string | null; price: number | null; km: number | null; fuel: string | null; registration: string | null; photo_urls: string[] | null; status: string; verkocht_op: string | null };

const C = { bg: "#08090B", card: "#0E1013", line: "#1E2126", text: "#F2F3F4", mute: "#8A929C", body: "#B7BEC7", accent: "#4C8DF6", bad: "#E5484D", good: "#30A46C" };

const btn = (primary = false, danger = false): React.CSSProperties => ({
  padding: "6px 12px", borderRadius: 6, fontSize: 13, cursor: "pointer",
  border: `1px solid ${danger ? C.bad : primary ? C.accent : C.line}`,
  background: primary ? C.accent : "transparent", color: primary ? "#fff" : danger ? C.bad : C.text,
});

export default function AdminPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [current, setCurrent] = useState<{ offer: Offer; cars: Car[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pdf, setPdf] = useState<{ url: string; filename: string; pages: number; missing: number[] } | null>(null);
  const [tab, setTab] = useState<"voorraad" | "b2b">("voorraad");
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const api = useCallback(async (path: string, init: RequestInit = {}) => {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error("Niet ingelogd.");
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${token}`);
    const res = await fetch(path, { ...init, headers });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || `Fout ${res.status}`);
    return json;
  }, []);

  const loadOffers = useCallback(async () => {
    setOffers(await api("/api/admin/offers"));
  }, [api]);

  const loadVehicles = useCallback(async () => {
    const { data, error } = await supabase
      .from("vehicles")
      .select("id, voertuignummer, brand, model, uitvoering, price, km, fuel, registration, photo_urls, status, verkocht_op")
      .order("status", { ascending: true })
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    setVehicles((data ?? []) as Vehicle[]);
  }, []);

  const openOffer = useCallback(async (id: string) => {
    const d = await api(`/api/admin/offers/${id}`);
    const o = offers.find((x) => x.id === id);
    setCurrent({ offer: { ...(o ?? d.offer), ...d.offer, cars: d.cars.length, photos_done: d.cars.filter((c: Car) => c.photos_status === "done").length }, cars: d.cars });
    setPdf(null);
  }, [api, offers]);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      if (data.session) {
        // Een ingelogde klant hoort hier niet: door naar het eigen dashboard.
        const { data: admin } = await supabase.rpc("is_caronix_admin");
        if (admin !== true) { router.replace("/klant"); return; }
      }
      setSignedIn(!!data.session);
      setReady(true);
      if (!data.session) router.replace("/login?next=/admin");
      if (data.session) {
        try { await Promise.all([loadOffers(), loadVehicles()]); } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : "Laden mislukt." }); }
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label); setMsg(null);
    try { await fn(); } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : "Er ging iets mis." }); }
    finally { setBusy(null); setProgress(null); }
  }

  const upload = (file: File) => run("Importeren…", async () => {
    const fd = new FormData(); fd.append("file", file);
    const o = await api("/api/admin/offers", { method: "POST", body: fd });
    await loadOffers(); await openOffer(o.id);
    setMsg({ ok: true, text: `${o.cars} auto's ingelezen. Haal nu de foto's op.` });
    if (fileRef.current) fileRef.current.value = "";
  });

  const fetchPhotos = (cars: Car[], offerId: string) => run("Foto's ophalen…", async () => {
    let done = 0, failed = 0;
    const queue = [...cars];
    const worker = async () => {
      for (let c = queue.shift(); c; c = queue.shift()) {
        setProgress(`Auto ${done + failed + 1} van ${cars.length}: ${c.merk} ${c.model}`);
        try { await api(`/api/admin/cars/${c.id}/photos`, { method: "POST" }); done++; } catch { failed++; }
      }
    };
    await Promise.all([worker(), worker()]);
    await loadOffers(); await openOffer(offerId);
    setMsg({ ok: failed === 0, text: `${done} auto's gelukt${failed ? `, ${failed} mislukt (zie status in de lijst)` : ""}.` });
  });

  const makePdf = (offerId: string) => run("PDF maken…", async () => {
    const { data } = await supabase.auth.getSession();
    const res = await fetch("/api/pdf", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token}` }, body: JSON.stringify({ offerId }) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error ? `${json.error}${json.detail ? ` (${json.detail})` : ""}` : `Fout ${res.status}`);
    setPdf({ url: json.url, filename: json.filename, pages: json.pages, missing: json.missing_photos ?? [] });
  });

  const delPhotos = (offerId: string) => {
    if (!window.confirm("Alle foto's van dit aanbod verwijderen? De autogegevens blijven staan.")) return;
    run("Foto's verwijderen…", async () => {
      const r = await api(`/api/admin/offers/${offerId}/photos`, { method: "DELETE" });
      await loadOffers(); await openOffer(offerId);
      setMsg({ ok: true, text: `${r.removed} foto's verwijderd.` });
    });
  };

  const delOffer = (offerId: string) => {
    if (!window.confirm("Dit hele aanbod verwijderen (gegevens, foto's en PDF)? Gedeelde galerijlinks werken daarna niet meer.")) return;
    run("Verwijderen…", async () => {
      await api(`/api/admin/offers/${offerId}`, { method: "DELETE" });
      setCurrent(null); await loadOffers();
      setMsg({ ok: true, text: "Aanbod verwijderd." });
    });
  };

  const adopt = (offer: Offer, car: Car) => {
    if (!window.confirm(`${car.merk} ${car.model} overnemen in je eigen voorraad?\n\nDe auto staat daarna direct op de openbare voorraadpagina. Controleer meteen prijs, BPM en omschrijving via Wijzigen.`)) return;
    run("Overnemen…", async () => {
      const r = await api(`/api/admin/cars/${car.id}/adopt`, { method: "POST" });
      await Promise.all([loadVehicles(), openOffer(offer.id)]);
      setMsg({ ok: true, text: `${car.merk} ${car.model} overgenomen met ${r.photos} foto's. Open Wijzigen om prijs en BPM te controleren.` });
    });
  };

  const setSold = (v: Vehicle, sold: boolean) => {
    const vraag = sold
      ? `${v.brand} ${v.model} als verkocht markeren?\n\nDe auto verdwijnt uit de voorraadlijst en de sitemap. De pagina blijft nog 60 dagen bereikbaar met de melding "verkocht" en geeft daarna vanzelf een 404.`
      : `${v.brand} ${v.model} weer beschikbaar maken?`;
    if (!window.confirm(vraag)) return;
    run("Bijwerken…", async () => {
      const { data: updated, error } = await supabase
        .from("vehicles")
        .update({ status: sold ? "verkocht" : "beschikbaar", verkocht_op: sold ? new Date().toISOString() : null })
        .eq("id", v.id)
        .select("id");
      if (error) throw new Error(error.message);
      if (!updated || updated.length === 0) throw new Error("Wijzigen niet toegestaan.");
      await loadVehicles();
      setMsg({ ok: true, text: `${v.brand} ${v.model} is nu ${sold ? "verkocht" : "weer beschikbaar"}.` });
    });
  };

  const delVehicle = (v: Vehicle) => {
    if (!window.confirm(`${v.brand} ${v.model} definitief verwijderen?\n\nGebruik dit alleen voor foutieve invoer of een testauto. Is de auto verkocht, kies dan liever "Verkocht", dan blijft het nummer bewaard en vangt Google bezoekers netjes op. Dit kan niet ongedaan worden gemaakt.`)) return;
    run("Verwijderen…", async () => {
      const { data: removed, error } = await supabase.from("vehicles").delete().eq("id", v.id).select("id");
      if (error) throw new Error(error.code === "23503" ? "Deze auto hoort bij een klantdossier en kan niet worden verwijderd. Markeer hem als Verkocht." : error.message);
      if (!removed || removed.length === 0) throw new Error("Verwijderen niet toegestaan of de auto bestaat al niet meer.");
      const files = (v.photo_urls ?? []).map((u) => decodeURIComponent(u.split("/vehicle-photos/")[1] ?? "")).filter(Boolean);
      if (files.length) await supabase.storage.from("vehicle-photos").remove(files);
      await loadVehicles();
      setMsg({ ok: true, text: `${v.brand} ${v.model} verwijderd.` });
    });
  };

  const copyLink = async (offer: Offer, car: Car) => {
    await navigator.clipboard.writeText(`${window.location.origin}/aanbod/${offer.code}/${car.nr}`);
    setMsg({ ok: true, text: `Galerijlink van nr. ${car.nr} gekopieerd.` });
  };

  if (!ready) return <div style={{ background: C.bg, minHeight: "100vh" }} />;
  if (!signedIn)
    return (
      <div style={{ background: C.bg, minHeight: "100vh", color: C.body }} className="flex items-center justify-center">
        <div className="text-center">
          <p className="mb-4">Je bent niet ingelogd.</p>
          <Link href="/login?next=/admin" style={btn(true)}>Inloggen</Link>
        </div>
      </div>
    );

  return (
    <div style={{ background: C.bg, minHeight: "100vh", color: C.body }}>
      <div className="flex items-center justify-between px-6 md:px-10 py-4 border-b" style={{ borderColor: C.line }}>
        <span className="text-lg" style={{ color: C.text, fontWeight: 700 }}>CARONIX · Beheer</span>
        <div className="flex items-center gap-2">
          <Link href="/" style={{ ...btn(), display: "inline-block" }}>Naar website →</Link>
          <button style={btn()} onClick={async () => { await supabase.auth.signOut(); router.push("/login"); }}>Uitloggen</button>
        </div>
      </div>

      <div className="px-6 md:px-10 py-8 max-w-6xl mx-auto text-sm">
        {msg && <div className="mb-4 p-3 rounded" style={{ border: `1px solid ${msg.ok ? C.good : C.bad}`, color: msg.ok ? C.good : C.bad }}>{msg.text}</div>}
        {busy && <div className="mb-4 p-3 rounded" style={{ border: `1px solid ${C.line}`, color: C.text }}>{busy} {progress}</div>}

        <div className="flex gap-2 mb-6">
          {([["voorraad", `Eigen voorraad (${vehicles.filter((v) => v.status !== "verkocht").length})`], ["b2b", "B2B-aanbod Denemarken"]] as const).map(([k, label]) => (
            <button key={k} onClick={() => setTab(k)} style={{ ...btn(tab === k), padding: "8px 16px" }}>{label}</button>
          ))}
          <Link href="/admin/klanten" style={{ ...btn(), padding: "8px 16px", display: "inline-block" }}>Klanten &amp; dossiers</Link>
        </div>

        {tab === "voorraad" && (
          <section className="mb-8">
            <div className="flex items-center justify-between mb-3">
              <h2 style={{ color: C.text, fontWeight: 600 }}>Eigen voorraad</h2>
              <Link href="/dashboard/nieuw" style={{ ...btn(true), display: "inline-block" }}>+ Voertuig toevoegen</Link>
            </div>
            {vehicles.length === 0 ? <p style={{ color: C.mute }}>Nog geen voertuigen in de voorraad.</p> : (
              <div style={{ overflowX: "auto" }}>
                <table className="w-full text-left">
                  <thead style={{ color: C.mute }}>
                    <tr><th className="py-2 pr-3" /><th className="pr-3">Auto</th><th className="pr-3">1e reg.</th><th className="pr-3">Km</th><th className="pr-3">Prijs</th><th className="pr-3">Foto&apos;s</th><th /></tr>
                  </thead>
                  <tbody>
                    {vehicles.map((v) => (
                      <tr key={v.id} className="border-t" style={{ borderColor: C.line, opacity: v.status === "verkocht" ? 0.6 : 1 }}>
                        <td className="py-2 pr-3">
                          {v.photo_urls?.[0] && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={v.photo_urls[0]} alt="" width={72} height={48} loading="lazy" style={{ width: 72, height: 48, objectFit: "cover", borderRadius: 4 }} />
                          )}
                        </td>
                        <td className="pr-3"><span style={{ color: C.text }}>{v.brand} {v.model}</span><br /><span style={{ color: C.mute }}>{v.uitvoering} · nr. {v.voertuignummer}</span>{v.status === "verkocht" && <><br /><span style={{ color: C.bad }}>Verkocht{v.verkocht_op ? ` op ${new Date(v.verkocht_op).toLocaleDateString("nl-NL")}` : ""}</span></>}</td>
                        <td className="pr-3">{v.registration ? v.registration.slice(0, 7).split("-").reverse().join("-") : "-"}</td>
                        <td className="pr-3">{v.km?.toLocaleString("nl-NL") ?? "-"}</td>
                        <td className="pr-3">{v.price != null ? `€${Number(v.price).toLocaleString("nl-NL")}` : "-"}</td>
                        <td className="pr-3">{v.photo_urls?.length ?? 0}</td>
                        <td className="text-right whitespace-nowrap">
                          <Link href={`/voorraad/${maakSlug(v.brand ?? "", v.model ?? "", v.voertuignummer)}`} target="_blank" style={{ ...btn(), display: "inline-block" }}>Bekijk</Link>{" "}
                          <Link href={`/dashboard/bewerken/${v.id}`} style={{ ...btn(), display: "inline-block" }}>Wijzigen</Link>{" "}
                          <button style={btn()} disabled={!!busy} onClick={() => setSold(v, v.status !== "verkocht")}>{v.status === "verkocht" ? "Terugzetten" : "Verkocht"}</button>{" "}
                          <button style={btn(false, true)} disabled={!!busy} onClick={() => delVehicle(v)}>Verwijderen</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {tab === "b2b" && (<>
        <section className="mb-8 p-4 rounded" style={{ background: C.card, border: `1px solid ${C.line}` }}>
          <h2 style={{ color: C.text, fontWeight: 600 }} className="mb-2">Nieuw aanbod inlezen</h2>
          <p className="mb-3" style={{ color: C.mute }}>Kies het Excel-bestand van de leverancier (.xlsx). Prijzen uit de kolom MARGE worden als klantprijs gebruikt.</p>
          <input ref={fileRef} type="file" accept=".xlsx" disabled={!!busy} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        </section>

        <section className="mb-8">
          <h2 style={{ color: C.text, fontWeight: 600 }} className="mb-2">Aanbodlijsten</h2>
          {offers.length === 0 ? <p style={{ color: C.mute }}>Nog geen aanbod ingelezen.</p> : (
            <ul>
              {offers.map((o) => (
                <li key={o.id} className="flex items-center justify-between py-2 border-b" style={{ borderColor: C.line }}>
                  <span>
                    <span style={{ color: C.text }}>{o.offer_date ?? "-"}</span> · {o.title} · {o.cars} auto&apos;s · foto&apos;s {o.photos_done}/{o.cars}
                    <span style={{ color: C.mute }}> · {o.source_file}</span>
                  </span>
                  <button style={btn(current?.offer.id === o.id)} disabled={!!busy} onClick={() => run("Openen…", () => openOffer(o.id))}>Openen</button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {current && (
          <section>
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <h2 style={{ color: C.text, fontWeight: 600 }} className="mr-auto">Aanbod {current.offer.offer_date} · {current.cars.length} auto&apos;s</h2>
              <button style={btn(true)} disabled={!!busy} onClick={() => fetchPhotos(current.cars.filter((c) => c.photos_status !== "done"), current.offer.id)}>Haal ontbrekende foto&apos;s op</button>
              <button style={btn()} disabled={!!busy} onClick={() => makePdf(current.offer.id)}>PDF maken</button>
              <button style={btn(false, true)} disabled={!!busy} onClick={() => delPhotos(current.offer.id)}>Verwijder alle foto&apos;s</button>
              <button style={btn(false, true)} disabled={!!busy} onClick={() => delOffer(current.offer.id)}>Verwijder aanbod</button>
            </div>

            {pdf && (
              <div className="mb-4 p-3 rounded" style={{ border: `1px solid ${C.good}` }}>
                <a href={pdf.url} style={{ color: C.accent, textDecoration: "underline" }}>Download {pdf.filename}</a> ({pdf.pages} pagina&apos;s, link 1 uur geldig)
                {pdf.missing.length > 0 && <span style={{ color: C.bad }}> · Zonder foto: nr. {pdf.missing.join(", ")}</span>}
              </div>
            )}

            <div style={{ overflowX: "auto" }}>
              <table className="w-full text-left">
                <thead style={{ color: C.mute }}>
                  <tr><th className="py-2 pr-3">Nr</th><th className="pr-3">Auto</th><th className="pr-3">Km</th><th className="pr-3">Prijs</th><th className="pr-3">Foto&apos;s</th><th className="pr-3">Status</th><th /></tr>
                </thead>
                <tbody>
                  {current.cars.map((c) => (
                    <tr key={c.id} className="border-t" style={{ borderColor: C.line }}>
                      <td className="py-2 pr-3">{c.nr}</td>
                      <td className="pr-3"><span style={{ color: C.text }}>{c.merk} {c.model}</span><br /><span style={{ color: C.mute }}>{c.variant}</span></td>
                      <td className="pr-3">{c.km?.toLocaleString("nl-NL") ?? "-"}</td>
                      <td className="pr-3">{c.price != null ? `€${Number(c.price).toLocaleString("nl-NL")}` : "-"}</td>
                      <td className="pr-3">{c.photo_count}</td>
                      <td className="pr-3" style={{ color: c.photos_status === "error" ? C.bad : c.photos_status === "done" ? C.good : C.mute }} title={c.photos_error ?? ""}>
                        {c.photos_status === "done" ? "klaar" : c.photos_status === "error" ? "fout" : "wacht"}
                        {c.photos_error && <><br /><span style={{ color: C.mute }}>{c.photos_error}</span></>}
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <button style={btn()} disabled={!!busy} onClick={() => fetchPhotos([c], current.offer.id)}>{c.photos_status === "done" ? "Opnieuw" : "Ophalen"}</button>{" "}
                        <button style={btn()} disabled={c.photo_count === 0} onClick={() => copyLink(current.offer, c)}>Link</button>{" "}
                        {c.vehicle_id ? (
                          <Link href={`/dashboard/bewerken/${c.vehicle_id}`} style={{ ...btn(), display: "inline-block", color: C.good, borderColor: C.good }}>In voorraad</Link>
                        ) : (
                          <button style={btn()} disabled={!!busy || c.photo_count === 0} title={c.photo_count === 0 ? "Haal eerst de foto's op" : "Overnemen in eigen voorraad"} onClick={() => adopt(current.offer, c)}>Overnemen</button>
                        )}{" "}
                        {c.photo_count > 0 && <a href={`/aanbod/${current.offer.code}/${c.nr}`} target="_blank" rel="noopener noreferrer" style={{ ...btn(), display: "inline-block" }}>Bekijk</a>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
        </>)}
      </div>
    </div>
  );
}
