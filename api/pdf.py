"""POST /api/pdf  {"offerId": "<uuid>"}  ->  {"url": "<ondertekende downloadlink>", ...}

Alleen voor de beheerder: het Supabase-token uit de Authorization-header wordt
gecontroleerd en het e-mailadres moet in ADMIN_EMAIL staan. De PDF wordt in de
private opslag gezet (Vercel-functies mogen max. ~4,5 MB terugsturen) en de
browser downloadt hem via een tijdelijke link.
"""
import json, os, sys, tempfile, datetime, urllib.request, urllib.error, urllib.parse
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler
from pathlib import Path

sys.path.insert(0, os.path.dirname(__file__))
import _core  # noqa: E402
from PIL import Image  # noqa: E402

BUCKET = "b2b-photos"
HERE = Path(__file__).parent


def env(name):
    v = os.environ.get(name, "").strip()
    if not v:
        raise RuntimeError(f"Omgevingsvariabele ontbreekt: {name}")
    return v


def http(method, url, headers=None, body=None, timeout=60):
    req = urllib.request.Request(url, data=body, method=method, headers=headers or {})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def svc_headers(extra=None):
    k = env("SUPABASE_SERVICE_ROLE_KEY")
    h = {"apikey": k, "Authorization": f"Bearer {k}"}
    h.update(extra or {})
    return h


def verify_admin(auth_header):
    """Geeft het e-mailadres terug als de aanvrager beheerder is, anders None."""
    if not auth_header or not auth_header.lower().startswith("bearer "):
        return None
    token = auth_header[7:].strip()
    try:
        raw = http("GET", env("NEXT_PUBLIC_SUPABASE_URL").rstrip("/") + "/auth/v1/user",
                   {"apikey": env("NEXT_PUBLIC_SUPABASE_ANON_KEY"), "Authorization": f"Bearer {token}"}, timeout=15)
        email = (json.loads(raw).get("email") or "").strip().lower()
    except Exception:
        return None
    allowed = [e.strip().lower() for e in os.environ.get("ADMIN_EMAIL", "").split(",") if e.strip()]
    return email if email and email in allowed else None


def rest(path):
    base = env("NEXT_PUBLIC_SUPABASE_URL").rstrip("/")
    return json.loads(http("GET", f"{base}/rest/v1/{path}", svc_headers(), timeout=30))


def fetch_photo(storage_path, dest):
    base = env("NEXT_PUBLIC_SUPABASE_URL").rstrip("/")
    quoted = urllib.parse.quote(storage_path)
    data = http("GET", f"{base}/storage/v1/object/{BUCKET}/{quoted}", svc_headers(), timeout=40)
    tmp = dest.with_suffix(".src")
    tmp.write_bytes(data)
    with Image.open(tmp) as im:
        im = im.convert("RGB")
        if im.width > 1400:
            im = im.resize((1400, int(im.height * 1400 / im.width)), Image.LANCZOS)
        im.save(dest, "JPEG", quality=82)
    tmp.unlink(missing_ok=True)
    return dest


def build_rows(cars, code, site):
    rows = []
    for c in cars:
        d = c.get("first_reg") or ""
        rows.append({
            "Merk": c.get("merk") or "", "Model": c.get("model") or "", "Variant": c.get("variant") or "",
            "type": c.get("body_type") or "", "VIN": c.get("vin") or "", "1st reg. date": d,
            "Brandstof": _core.vertaal_brandstof(c.get("fuel")), "Kleur": c.get("color") or "",
            "Km": str(c.get("km") or ""), "Price EUR": str(int(c["price"])) if c.get("price") is not None else "",
            "Price type": "Marge", "Foto link": f"{site}/aanbod/{code}/{c['nr']}",
            "Co2": str(c.get("co2") or ""), "_nr": c["nr"],
        })
    return rows


def render(offer, cars, photo_files, out_path):
    """photo_files: {car_nr: Path of None}. Geeft (aantal_paginas, [nrs zonder foto])."""
    site = os.environ.get("SITE_URL", "https://www.caronix.nl").rstrip("/")
    rows = build_rows(cars, offer["code"], site)
    datum = datetime.date.fromisoformat(offer["offer_date"]).strftime("%d-%m-%Y") if offer.get("offer_date") else None
    missing = []

    def photo_for(row):
        p = photo_files.get(row["_nr"])
        if p and Path(p).exists():
            return p, None
        missing.append(row["_nr"])
        return None, "geen foto"

    kw = dict(logo_path=str(HERE / "assets" / "logo_caronix.jpg"),
              new_logo_path=str(HERE / "assets" / "logo_caronix_nieuw.png"), aanbod_datum=datum)
    _core.build_pdf(rows, out_path, photo_for, **kw)
    pages = _core.LAST_PAGES
    missing.clear()
    _core.build_pdf(rows, out_path, photo_for, total_pages_override=pages, **kw)   # 2e keer: juiste paginatelling
    return pages, sorted(set(missing))


def generate(offer_id):
    base = env("NEXT_PUBLIC_SUPABASE_URL").rstrip("/")
    offers = rest(f"b2b_offers?id=eq.{urllib.parse.quote(offer_id)}&select=*")
    if not offers:
        raise LookupError("Aanbod niet gevonden")
    offer = offers[0]
    cars = rest(f"b2b_cars?offer_id=eq.{urllib.parse.quote(offer_id)}&select=*&order=nr")
    if not cars:
        raise LookupError("Dit aanbod heeft geen auto's")
    ids = ",".join(c["id"] for c in cars)
    photos = rest(f"b2b_photos?car_id=in.({ids})&select=car_id,storage_path,sort_order&order=sort_order")
    first = {}
    for p in photos:
        first.setdefault(p["car_id"], p["storage_path"])
    tmp = Path(tempfile.mkdtemp())
    files = {}

    def job(c):
        sp = first.get(c["id"])
        if not sp:
            return c["nr"], None
        try:
            return c["nr"], fetch_photo(sp, tmp / f"{c['nr']}.jpg")
        except Exception:
            return c["nr"], None

    with ThreadPoolExecutor(max_workers=8) as ex:
        for nr, path in ex.map(job, cars):
            files[nr] = path

    datum = datetime.date.today().strftime("%d-%m-%Y")
    fname = f"Caronix-B2B-Aanbod-Denemarken-{datum}.pdf"
    out = tmp / fname
    pages, missing = render(offer, cars, files, out)

    storage_path = f"pdfs/{offer['code']}/{fname}"
    http("POST", f"{base}/storage/v1/object/{BUCKET}/{urllib.parse.quote(storage_path)}",
         svc_headers({"Content-Type": "application/pdf", "x-upsert": "true"}), out.read_bytes(), timeout=120)
    signed = json.loads(http("POST", f"{base}/storage/v1/object/sign/{BUCKET}/{urllib.parse.quote(storage_path)}",
                             svc_headers({"Content-Type": "application/json"}),
                             json.dumps({"expiresIn": 3600}).encode(), timeout=30))
    url = base + "/storage/v1" + signed["signedURL"] + "&download=" + urllib.parse.quote(fname)
    return {"url": url, "filename": fname, "pages": pages, "cars": len(cars), "missing_photos": missing}


class handler(BaseHTTPRequestHandler):
    def _send(self, status, payload):
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        try:
            if not verify_admin(self.headers.get("Authorization")):
                return self._send(401, {"error": "Niet ingelogd of geen toegang."})
            n = int(self.headers.get("Content-Length") or 0)
            offer_id = (json.loads(self.rfile.read(n) or b"{}")).get("offerId")
            if not offer_id:
                return self._send(400, {"error": "offerId ontbreekt."})
            return self._send(200, generate(offer_id))
        except LookupError as e:
            return self._send(404, {"error": str(e)})
        except Exception as e:  # noqa: BLE001
            print("PDF-fout:", repr(e))
            return self._send(500, {"error": "PDF maken mislukt.", "detail": str(e)[:300]})

    def do_GET(self):
        self._send(405, {"error": "Gebruik POST."})
