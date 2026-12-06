/** Vertaalt Deense/Engelse leveranciersgegevens naar de schrijfwijze van de eigen voorraad. */

const FUEL: Record<string, string> = {
  benzin: "Benzine", benzine: "Benzine", petrol: "Benzine", gasoline: "Benzine",
  hybride: "Hybride", hybrid: "Hybride", phev: "PHEV",
  diesel: "Diesel", el: "EV", elektrisk: "EV", electric: "EV", elektrisch: "EV", ev: "EV",
};

const COLOR: Record<string, string> = {
  black: "Zwart", grey: "Grijs", gray: "Grijs", white: "Wit", blue: "Blauw", red: "Rood",
  silver: "Zilver", green: "Groen", brown: "Bruin", yellow: "Geel", orange: "Oranje", beige: "Beige",
};

const BODY: Record<string, string> = {
  sedan: "Sedan", suv: "SUV", stationcar: "Stationwagen", "stationwagen": "Stationwagen",
  hatchback: "Hatchback", mpv: "MPV", "7 pers.": "MPV", coupe: "Coupé", "coupé": "Coupé", cabrio: "Cabrio",
};

const lookup = (map: Record<string, string>, v: string | null | undefined) => {
  const s = (v ?? "").trim();
  if (!s) return null;
  return map[s.toLowerCase()] ?? s;
};

export const mapFuel = (v: string | null) => lookup(FUEL, v);
export const mapColor = (v: string | null) => lookup(COLOR, v);
export const mapBody = (v: string | null) => lookup(BODY, v);

/** Afgeleid uit de variantnaam, bv. "2.0 188HP Automatic Sport". */
export function mapTransmission(variant: string | null): string | null {
  const s = (variant ?? "").toLowerCase();
  if (s.includes("automatic") || s.includes("automat")) return "Automaat";
  if (s.includes("manual") || s.includes("manuel")) return "Handgeschakeld";
  return null;
}

/** "2.0 188HP Automatic Sport" -> "2.0 188HP Sport"; wat overblijft is de uitvoering. */
export function mapUitvoering(variant: string | null): string | null {
  const s = (variant ?? "")
    .replace(/\b(automatic|manual)\b/gi, "")
    .replace(/(^|\s)-(?=\s|$)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return s || null;
}
