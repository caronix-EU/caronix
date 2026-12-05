import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { supabaseAdmin, B2B_BUCKET } from "@/lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ code: string; nr: string }> };

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: "Foto's | Caronix B2B-aanbod",
    robots: { index: false, follow: false, nocache: true },
  };
}

function fmtDate(iso: string | null) {
  if (!iso) return "-";
  const [y, m, d] = iso.split("-");
  return d && m && y ? `${d}-${m}-${y}` : iso;
}

export default async function GalleryPage({ params }: Props) {
  const { code, nr: nrRaw } = await params;
  const nr = Number(nrRaw);
  if (!/^[a-f0-9]{24}$/.test(code) || !Number.isInteger(nr) || nr < 1) notFound();

  const sb = supabaseAdmin();
  const { data: offer } = await sb.from("b2b_offers").select("id, offer_date").eq("code", code).maybeSingle();
  if (!offer) notFound();
  const { data: cars } = await sb
    .from("b2b_cars")
    .select("id, nr, merk, model, variant, body_type, color, km, co2, fuel, first_reg")
    .eq("offer_id", offer.id)
    .order("nr");
  const car = cars?.find((c) => c.nr === nr);
  if (!car || !cars) notFound();

  const { data: photos } = await sb.from("b2b_photos").select("storage_path").eq("car_id", car.id).order("sort_order");
  const paths = (photos ?? []).map((p) => p.storage_path as string);
  const urls = paths.length ? ((await sb.storage.from(B2B_BUCKET).createSignedUrls(paths, 3600)).data ?? []) : [];

  const idx = cars.findIndex((c) => c.nr === nr);
  const prev = cars[idx - 1];
  const next = cars[idx + 1];
  const specs: [string, string][] = [
    ["1e registratie", fmtDate(car.first_reg)],
    ["Kilometerstand", car.km != null ? `${car.km.toLocaleString("nl-NL")} km` : "-"],
    ["Brandstof", car.fuel || "-"],
    ["Kleur", car.color || "-"],
    ["Type", car.body_type || "-"],
    ["CO2", car.co2 != null ? `${car.co2} g` : "-"],
  ];

  return (
    <div className="min-h-screen w-full" style={{ backgroundColor: "#08090B", color: "#B7BEC7" }}>
      <div className="flex items-center justify-between px-6 md:px-10 py-4 border-b" style={{ borderColor: "#1E2126" }}>
        <Link href="/" className="text-lg tracking-tight" style={{ color: "#F2F3F4", fontWeight: 700 }}>
          CARONIX
        </Link>
        <span className="text-xs" style={{ color: "#8A929C" }}>
          B2B-aanbod van {fmtDate(offer.offer_date)} · vertrouwelijk
        </span>
      </div>

      <div className="px-6 md:px-10 py-8 max-w-5xl mx-auto">
        <p className="text-xs mb-1" style={{ color: "#8A929C" }}>Nr. {String(car.nr).padStart(2, "0")}</p>
        <h1 className="text-2xl md:text-3xl" style={{ color: "#F2F3F4", fontWeight: 600 }}>
          {car.merk} {car.model}
        </h1>
        {car.variant && <p className="mt-1 text-sm">{car.variant}</p>}

        <dl className="mt-6 grid grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-3 text-sm">
          {specs.map(([k, v]) => (
            <div key={k} className="border-b pb-2" style={{ borderColor: "#1E2126" }}>
              <dt className="text-xs" style={{ color: "#8A929C" }}>{k}</dt>
              <dd style={{ color: "#F2F3F4" }}>{v}</dd>
            </div>
          ))}
        </dl>

        {urls.length === 0 ? (
          <p className="mt-10 text-sm">Foto&apos;s van deze auto zijn niet meer beschikbaar. Neem contact op met Caronix.</p>
        ) : (
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {urls.map((u, i) =>
              u.signedUrl ? (
                <a key={i} href={u.signedUrl} target="_blank" rel="noopener noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={u.signedUrl}
                    alt={`${car.merk} ${car.model} foto ${i + 1}`}
                    loading={i < 2 ? "eager" : "lazy"}
                    className="w-full rounded"
                    style={{ backgroundColor: "#12151A" }}
                  />
                </a>
              ) : null,
            )}
          </div>
        )}

        <div className="mt-10 flex justify-between text-sm">
          {prev ? <Link href={`/aanbod/${code}/${prev.nr}`} style={{ color: "#8A929C" }}>← Nr. {String(prev.nr).padStart(2, "0")} {prev.merk} {prev.model}</Link> : <span />}
          {next ? <Link href={`/aanbod/${code}/${next.nr}`} style={{ color: "#8A929C" }}>Nr. {String(next.nr).padStart(2, "0")} {next.merk} {next.model} →</Link> : <span />}
        </div>

        <p className="mt-10 text-xs" style={{ color: "#8A929C" }}>
          Vragen of interesse? Mail <a href="mailto:info@caronix.nl" style={{ color: "#F2F3F4" }}>info@caronix.nl</a>. Dit aanbod is vertrouwelijk; niet delen zonder toestemming van Caronix.
        </p>
      </div>
    </div>
  );
}
