import ExcelJS from "exceljs";

export interface ParsedCar {
  nr: number;
  merk: string;
  model: string;
  variant: string;
  body_type: string;
  vin: string;
  color: string;
  km: number | null;
  price: number | null;
  co2: number | null;
  fuel: string;
  first_reg: string | null;
  dropbox_url: string | null;
}

const REQUIRED = ["merk", "model", "chassisnummer", "picture"];

function text(v: ExcelJS.CellValue | undefined): string {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object") {
    const o = v as unknown as Record<string, unknown>;
    if (typeof o.hyperlink === "string") return o.hyperlink;
    if (Array.isArray(o.richText)) return (o.richText as { text: string }[]).map((t) => t.text).join("");
    if (typeof o.text === "string") return o.text;
    if (o.result != null) return text(o.result as ExcelJS.CellValue);
    return "";
  }
  return String(v).replace(/\u00a0/g, " ").trim();
}

function digits(v: ExcelJS.CellValue | undefined): number | null {
  if (typeof v === "number") return Math.round(v);
  const d = text(v).replace(/\D/g, "");
  return d ? parseInt(d, 10) : null;
}

function isoDate(v: ExcelJS.CellValue | undefined): string | null {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const s = text(v);
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

/** Datum uit bestandsnaam als 03122026 (ddmmjjjj); anders vandaag. */
export function offerDateFromFilename(name: string): string {
  const m = name.match(/(\d{2})(\d{2})(20\d{2})/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return new Date().toISOString().slice(0, 10);
}

export async function parseOfferExcel(buf: ArrayBuffer): Promise<ParsedCar[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const ws = wb.worksheets[0];
  if (!ws) throw new Error("Geen werkblad gevonden in het Excel-bestand.");

  const cols = new Map<string, number>();
  ws.getRow(1).eachCell((cell, n) => cols.set(text(cell.value).toLowerCase(), n));
  const missing = REQUIRED.filter((c) => !cols.has(c));
  if (missing.length) throw new Error(`Kolommen ontbreken in de Excel: ${missing.join(", ")}`);

  const get = (row: ExcelJS.Row, name: string) => {
    const n = cols.get(name);
    return n ? row.getCell(n).value : undefined;
  };
  const priceCol = cols.has("marge") ? "marge" : cols.has("price eur") ? "price eur" : "prijs";

  const cars: Omit<ParsedCar, "nr">[] = [];
  ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) return;
    const merk = text(get(row, "merk"));
    if (!merk) return;
    const link = text(get(row, "picture"));
    cars.push({
      merk,
      model: text(get(row, "model")),
      variant: text(get(row, "variant")),
      body_type: text(get(row, "type")),
      vin: text(get(row, "chassisnummer")),
      color: text(get(row, "kleur")),
      km: digits(get(row, "km")),
      price: digits(get(row, priceCol)),
      co2: digits(get(row, "co2")),
      fuel: text(get(row, "brandstof")),
      first_reg: isoDate(get(row, "1e registratie")),
      dropbox_url: /^https?:\/\//i.test(link) ? link : null,
    });
  });
  if (cars.length === 0) throw new Error("Geen auto's gevonden in het Excel-bestand.");

  // Zelfde volgorde als het oude script: merk, model, variant (alfabetisch).
  const key = (c: Omit<ParsedCar, "nr">) => `${c.merk}\u0000${c.model}\u0000${c.variant}`.toLowerCase();
  cars.sort((a, b) => key(a).localeCompare(key(b), "nl", { numeric: true }));
  return cars.map((c, i) => ({ nr: i + 1, ...c }));
}
