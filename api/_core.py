"""Caronix B2B-aanbod PDF - opmaak overgenomen uit Generate-Aanbod.py.
Gewijzigd: foto's komen uit eigen opslag (via photo_for) en 'Bekijk alle foto's'
verwijst naar de galerij op caronix.nl in plaats van naar Dropbox."""
import io, os, re, datetime
from pathlib import Path
from PIL import Image
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.colors import HexColor
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_LEFT, TA_RIGHT
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, Image as RLImage, KeepTogether
W, H = A4
COMPANY="Caronix"; WEBSITE="www.caronix.nl"; EMAIL="info@caronix.nl"
PHOTO_W, PHOTO_H = 174*mm, 78*mm
LAST_PAGES = 0

def parse_dutch_number(v):
    if v is None: return None
    s=str(v).strip().replace('\u00a0','').replace(' ','').replace('\u20ac','').replace('km','').replace('g','')
    if not s or s.lower() in ('nan','none','-'): return None
    if ',' in s and '.' in s: s=s.replace('.','').replace(',','.')
    elif ',' in s:
        parts=s.split(',')
        if len(parts)==2 and len(parts[1])==3: s=s.replace(',','')
        else: s=s.replace(',','.')
    elif '.' in s:
        parts=s.split('.')
        if len(parts)==2 and len(parts[1])==3: s=s.replace('.','')
        elif len(parts)==2 and len(parts[1]) in (1,2):
            try:
                val=float(s)
                if val<1000: return int(round(val*1000))
            except: pass
    try: f=float(s)
    except: return None
    if f<1000 and f>0: return int(round(f*1000))
    return int(round(f))
def fmt_int(v):
    if v is None: return ""
    try: return f"{int(v):,}".replace(",",".")
    except: return str(v)
def fmt_km(v):
    n=parse_dutch_number(v); return f"{fmt_int(n)} km" if n is not None else str(v or "")
def fmt_price(v, ptype="Marge"):
    n=parse_dutch_number(v)
    if n is None: return ""
    label="marge" if str(ptype or "").strip().lower().startswith("marg") else "netto"
    return f"\u20ac{fmt_int(n)} {label}"
def fmt_date(v):
    s=str(v or "").strip()
    if not s or s.lower() in ('nan','none','nat'): return ""
    m=re.match(r"^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$", s)
    if m: return f"{int(m.group(1)):02d}-{int(m.group(2)):02d}-{m.group(3)}"
    m=re.match(r"^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})", s)
    if m: return f"{int(m.group(3)):02d}-{int(m.group(2)):02d}-{m.group(1)}"
    return s
def fmt_co2(v):
    s=str(v or "").strip()
    if not s or s.lower() in ('nan','none','-',''): return ""
    # CO2 = 0 bestaat niet: in Excel staat vaak een 0 (of formule die 0 geeft) waar niks is ingevuld.
    # Toon dan niks (in PDF wordt dat '-'), nooit '0 g'.
    _m = re.search(r"\d+(?:[.,]\d+)?", s)
    if _m:
        try:
            if float(_m.group(0).replace(",",".")) == 0: return ""
        except Exception: pass
    if re.search(r"\d", s): return s if "g" in s.lower() else s+" g"
    return s
def clean(s):
    s=str(s or "").strip(); return "" if s.lower() in ('nan','none','nat','') else s
BRANDSTOF_NL={"petrol":"Benzin","benzine":"Benzin","benzin":"Benzin","hev":"Hybride","hybrid":"Hybride","hybride":"Hybride","electric":"Elektrisch","elektrisch":"Elektrisch","ev":"Elektrisch","diesel":"Diesel","phev":"PHEV","lpg":"LPG","cng":"CNG"}
def vertaal_brandstof(v):
    s=clean(v)
    return BRANDSTOF_NL.get(s.lower(), s)
def fit_inside(w_px,h_px):
    scale=min(PHOTO_W/w_px, PHOTO_H/h_px); return w_px*scale, h_px*scale
def header_footer(canvas, doc, total_pages=1, logo_path=None):
    # Alleen footer - GEEN logo en GEEN streep meer bovenaan.
    # Logo staat nu IN de titelrij, naast "Actueel aanbod...".
    canvas.saveState()
    # Footer, 3 regels, 4mm omhoog (ruimte voor de vertrouwelijkheidszin):
    # 17mm: Caronix | www.caronix.nl (klikbaar) | info@caronix.nl (klikbaar) + Pagina X van Y
    # 13mm: Richtprijzen-zin
    #  9mm: vertrouwelijkheidszin (schuin, grijs, rustig)
    _fy = 17*mm; _fx = 15*mm
    canvas.setFont("Helvetica", 7.5); canvas.setFillColor(HexColor("#222222"))
    _p1 = f"{COMPANY}  |  "
    canvas.drawString(_fx, _fy, _p1); _fx += canvas.stringWidth(_p1, "Helvetica", 7.5)
    canvas.linkURL("https://www.caronix.nl", (_fx, _fy-2, _fx + canvas.stringWidth(WEBSITE, "Helvetica", 7.5), _fy+9), relative=0)
    canvas.drawString(_fx, _fy, WEBSITE); _fx += canvas.stringWidth(WEBSITE, "Helvetica", 7.5)
    _p2 = "  |  "
    canvas.drawString(_fx, _fy, _p2); _fx += canvas.stringWidth(_p2, "Helvetica", 7.5)
    canvas.linkURL(f"mailto:{EMAIL}", (_fx, _fy-2, _fx + canvas.stringWidth(EMAIL, "Helvetica", 7.5), _fy+9), relative=0)
    canvas.drawString(_fx, _fy, EMAIL)
    canvas.setFont("Helvetica", 7.5); canvas.setFillColor(HexColor("#666666"))
    canvas.drawRightString(W-15*mm, _fy, f"Pagina {doc.page} van {total_pages}")
    canvas.setFont("Helvetica", 6.5); canvas.setFillColor(HexColor("#888888"))
    canvas.drawString(15*mm, 13*mm, "Richtprijzen, onder voorbehoud van verkoop. Exclusief bemiddeling, transport, invoerkosten en BPM.")
    canvas.setFont("Helvetica-Oblique", 6.5); canvas.setFillColor(HexColor("#888888"))
    canvas.drawString(15*mm, 9*mm, "Dit aanbod is vertrouwelijk en uitsluitend bestemd voor de geadresseerde. Niet doorsturen, kopiëren of publiceren zonder toestemming van Caronix.")
    canvas.restoreState()
def build_pdf(rows, out_path, photo_for, logo_path=None, new_logo_path=None, aanbod_datum=None, total_pages_override=None):
    # BEWUST GEEN SORTING: volgorde = Excel-volgorde, precies zoals de leverancier / jij hem aanlevert.
    # Nr. wordt in die volgorde toegekend, in overzicht EN op de detailpagina's.
    # Dus: staat Audi Q2 in Excel op rij 1, dan is hij in de PDF ook Nr. 01. Niets wordt omgegooid.
    styles={
        "h1": ParagraphStyle("h1",fontName="Helvetica-Bold",fontSize=15,leading=18,alignment=TA_LEFT,textColor=HexColor("#111111")),
        "intro": ParagraphStyle("intro",fontName="Helvetica",fontSize=8.5,leading=11,alignment=TA_LEFT,textColor=HexColor("#444444")),
        "title": ParagraphStyle("title",fontName="Helvetica-Bold",fontSize=11,leading=13,alignment=TA_LEFT,textColor=HexColor("#111111")),
        "variant": ParagraphStyle("variant",fontName="Helvetica",fontSize=8.5,leading=10,alignment=TA_LEFT,textColor=HexColor("#555555")),
        "price": ParagraphStyle("price",fontName="Helvetica-Bold",fontSize=11,leading=13,alignment=TA_RIGHT,textColor=HexColor("#111111")),
        "label": ParagraphStyle("label",fontName="Helvetica",fontSize=7.5,leading=9,textColor=HexColor("#888888")),
        "value": ParagraphStyle("value",fontName="Helvetica-Bold",fontSize=8.5,leading=10,textColor=HexColor("#222222")),
        "link": ParagraphStyle("link",fontName="Helvetica-Bold",fontSize=8.5,leading=10,textColor=HexColor("#1A5CAA")),
        "sub": ParagraphStyle("sub",fontName="Helvetica",fontSize=8.5,leading=10,textColor=HexColor("#333333")),
        "ov_h": ParagraphStyle("ov_h",fontName="Helvetica-Bold",fontSize=7,leading=8.5,textColor=HexColor("#FFFFFF")),
        "ov": ParagraphStyle("ov",fontName="Helvetica",fontSize=7,leading=8.5,textColor=HexColor("#222222")),
        "ov_b": ParagraphStyle("ov_b",fontName="Helvetica-Bold",fontSize=7,leading=8.5,textColor=HexColor("#222222")),
        "ov_r": ParagraphStyle("ov_r",fontName="Helvetica-Bold",fontSize=7,leading=8.5,alignment=TA_RIGHT,textColor=HexColor("#222222")),
        "ov_title": ParagraphStyle("ov_title",fontName="Helvetica-Bold",fontSize=11,leading=13,alignment=TA_LEFT,textColor=HexColor("#111111")),
        "back": ParagraphStyle("back",fontName="Helvetica",fontSize=7.5,leading=10,alignment=TA_LEFT,textColor=HexColor("#1A5CAA")),
    }
    _ov_pages=max(1, (len(rows)+49)//50)
    total_pages=_ov_pages + max(1, (len(rows)+1)//2)
    if total_pages_override: total_pages=total_pages_override
    today=aanbod_datum or datetime.date.today().strftime("%d-%m-%Y")
    doc=SimpleDocTemplate(str(out_path),pagesize=A4,leftMargin=15*mm,rightMargin=15*mm,topMargin=15*mm,bottomMargin=20*mm,title=f"Caronix - B2B Aanbod: Auto's uit Denemarken ({today})",author="Caronix")
    def logo_cell():
        # Logo op dezelfde regelhoogte als de titel: ~14mm hoog, rechts uitgelijnd, verticaal gecentreerd
        if logo_path and Path(logo_path).exists():
            try:
                _lg = RLImage(str(logo_path), width=15.8*mm, height=14*mm)
                _lg.hAlign = "RIGHT"
                return _lg
            except Exception as e:
                print(f"  [WARN] logo kon niet geladen worden: {e}")
        return Paragraph("", styles["h1"])
    def page_header(with_subtitle=True):
        _rows = [[Paragraph("Caronix — B2B Aanbod: Auto's uit Denemarken", styles["h1"]), logo_cell()]]
        if with_subtitle:
            _rows.append([Paragraph(f"Aanbod van {today} &nbsp;|&nbsp; {len(rows)} auto's &nbsp;|&nbsp; Prijzen onder voorbehoud", styles["variant"]), Paragraph("", styles["variant"])])
        _tbl = Table(_rows, colWidths=[145*mm, 29*mm])
        _tbl.hAlign = "LEFT"
        _tbl.setStyle(TableStyle([("VALIGN",(0,0),(-1,-1),"MIDDLE"),("ALIGN",(0,0),(0,-1),"LEFT"),("LEFTPADDING",(0,0),(-1,-1),0),("RIGHTPADDING",(0,0),(-1,-1),0),("TOPPADDING",(0,0),(-1,-1),0),("BOTTOMPADDING",(0,0),(-1,-1),1)]))
        return _tbl
    # PAGINA 1: groot nieuw logo (zonder Driven by Dreams), links, ~85mm breed.
    # Alleen de breedte wordt vastgelegd; de verhouding (ca. 4.85:1) blijft behouden,
    # dus het logo vervormt NIET zoals in de kleine headercel zou gebeuren.
    # Detailpagina's (verderop) houden de oude kleine header met het vierkante icoon.
    _new_logo = new_logo_path
    _cover = []
    if _new_logo:
        try:
            _lg = RLImage(str(_new_logo), width=85*mm, height=17.5*mm)
            _lg.hAlign = "LEFT"
            _cover.append(_lg)
            _cover.append(Spacer(1,3*mm))
        except Exception as e:
            print(f"  [WARN] nieuw logo kon niet geladen worden: {e}")
    if _cover:
        _cover.append(Paragraph("B2B Aanbod: Auto's uit Denemarken", styles["h1"]))
        _cover.append(Spacer(1,1*mm))
        _cover.append(Paragraph(f"Aanbod van {today} &nbsp;|&nbsp; {len(rows)} auto's &nbsp;|&nbsp; Prijzen onder voorbehoud", styles["variant"]))
    else:
        _cover = [page_header(with_subtitle=True)]
    story=_cover + [Spacer(1,2*mm),
        Paragraph("Auto's zijn beschikbaar tot ze verkocht zijn &mdash; verkoop gaat snel, dus wees er snel bij.", styles["intro"]),
        Spacer(1,3*mm)]
    # --- OVERZICHT: beginpagina('s) met alle auto's, IN EXCEL-VOLGORDE ---
    # Klikbaar: elke rij (Nr. + Auto) linkt naar de detailpagina van diezelfde auto (anker 'auto-NN').
    # Teruglink: onder elke detail staat 'Terug naar overzicht' -> anker 'overzicht' hier.
    story.append(Paragraph('<a name="overzicht"/>Overzicht &mdash; alle auto\'s in &eacute;&eacute;n oogopslag', styles["ov_title"]))
    story.append(Spacer(1,2*mm))
    _ov_data = [[Paragraph(x, styles["ov_h"]) for x in ["Nr.", "Auto", "1e reg.", "Km", "Brandstof", "Kleur", "CO2", "Prijs"]]]
    for _i, _r in enumerate(rows):
        _auto = f"{clean(_r.get('Merk'))} {clean(_r.get('Model'))}".strip()
        _var = clean(_r.get('Variant'))
        if _var: _auto += f"<br/><font color='#777777' size='6'>{_var}</font>"
        _ov_data.append([
            Paragraph(f'<a href="#auto-{_i+1:02d}" color="#222222">{_i+1:02d}</a>', styles["ov"]),
            Paragraph(f'<a href="#auto-{_i+1:02d}" color="#222222">{_auto}</a>', styles["ov_b"]),
            Paragraph(fmt_date(_r.get('1st reg. date')), styles["ov"]),
            Paragraph(fmt_km(_r.get('Km')), styles["ov"]),
            Paragraph(clean(_r.get('Brandstof')), styles["ov"]),
            Paragraph(clean(_r.get('Kleur')), styles["ov"]),
            Paragraph(fmt_co2(_r.get('Co2')) or "-", styles["ov"]),
            Paragraph(fmt_price(_r.get('Price EUR'), _r.get('Price type')), styles["ov_r"]),
        ])
    _ov_tbl = Table(_ov_data, colWidths=[10*mm, 62*mm, 18*mm, 20*mm, 18*mm, 18*mm, 12*mm, 22*mm], repeatRows=1)
    _ov_style = [("BACKGROUND",(0,0),(-1,0),HexColor("#111111")),("TEXTCOLOR",(0,0),(-1,0),HexColor("#FFFFFF")),
                 ("VALIGN",(0,0),(-1,-1),"TOP"),("LEFTPADDING",(0,0),(-1,-1),2),("RIGHTPADDING",(0,0),(-1,-1),2),
                 ("TOPPADDING",(0,0),(-1,-1),1.5),("BOTTOMPADDING",(0,0),(-1,-1),1.5),
                 ("GRID",(0,0),(-1,-1),0.3,HexColor("#DDDDDD")),
                 ("LINEBELOW",(0,0),(-1,0),0.5,HexColor("#111111"))]
    for _r in range(1, len(_ov_data)):
        if _r % 2 == 0: _ov_style.append(("BACKGROUND",(0,_r),(-1,_r),HexColor("#F5F5F5")))
    _ov_tbl.setStyle(TableStyle(_ov_style))
    story.append(_ov_tbl)
    story.append(PageBreak())
    story.append(page_header(with_subtitle=False)); story.append(Spacer(1,3*mm))
    skipped=[]
    for i,row in enumerate(rows):
        ref=f"Nr. {i+1:02d}"
        merk,model=clean(row.get('Merk')),clean(row.get('Model'))
        title=f"{ref} &nbsp;-&nbsp; {merk} {model}".strip(); title=re.sub(r"\b(\w+)\s+\1\b",r"\1",title,flags=re.I)
        variant,typ=clean(row.get('Variant')),clean(row.get('type'))
        variant_line=" &nbsp;|&nbsp; ".join([x for x in [variant,typ] if x])
        price=fmt_price(row.get('Price EUR'),row.get('Price type'))
        img_path, reason = photo_for(row)
        if img_path and Path(img_path).exists():
            with Image.open(img_path) as _im: _dw,_dh=fit_inside(_im.width,_im.height)
            photo=RLImage(str(img_path),width=_dw,height=_dh); photo.hAlign="CENTER"
        else:
            r2=dict(row); r2['Reden']=reason; skipped.append(r2)
            photo=Table([[Paragraph(f"<font color='#888888'>Geen foto beschikbaar<br/>VIN {clean(row.get('VIN'))}</font>",styles["sub"])]],colWidths=[PHOTO_W],rowHeights=[PHOTO_H])
            photo.setStyle(TableStyle([("BACKGROUND",(0,0),(-1,-1),HexColor("#EEEEEE")),("VALIGN",(0,0),(-1,-1),"MIDDLE"),("ALIGN",(0,0),(-1,-1),"CENTER"),("BOX",(0,0),(-1,-1),0.5,HexColor("#DDDDDD"))]))
        def spec(label,value): return [Paragraph(label,styles["label"]),Paragraph(value or "-",styles["value"])]
        _db=clean(row.get('Foto link')); _db_esc=_db.replace("&","&amp;").replace('"',"&quot;")
        _link_html=f'<a href="{_db_esc}" color="#1A5CAA"><u>Bekijk alle foto\'s</u></a>' if _db else "-"
        _link_para=Paragraph(_link_html,styles["link"]) if _db else Paragraph("-",styles["value"])
        specs=Table([
            spec("1e registratie",fmt_date(row.get('1st reg. date')))+spec("Kilometerstand",fmt_km(row.get('Km'))),
            spec("Brandstof",clean(row.get('Brandstof')))+spec("Kleur",clean(row.get('Kleur'))),
            spec("Type",typ or "-")+spec("CO2",fmt_co2(row.get('Co2')) or "-"),
            [Paragraph("Chassisnummer",styles["label"]),Paragraph(clean(row.get('VIN')) or "-",styles["value"]),Paragraph("Foto's",styles["label"]),_link_para],
        ],colWidths=[32*mm,55*mm,32*mm,55*mm])
        specs.setStyle(TableStyle([("VALIGN",(0,0),(-1,-1),"TOP"),("LEFTPADDING",(0,0),(-1,-1),0),("RIGHTPADDING",(0,0),(-1,-1),2),("TOPPADDING",(0,0),(-1,-1),1),("BOTTOMPADDING",(0,0),(-1,-1),1),("LINEBELOW",(0,0),(-1,2),0.3,HexColor("#EEEEEE"))]))
        head=Table([[Paragraph(title,styles["title"]),Paragraph(price,styles["price"])],[Paragraph(variant_line,styles["variant"]),Paragraph("",styles["variant"])]],colWidths=[125*mm,49*mm])
        head.setStyle(TableStyle([("VALIGN",(0,0),(-1,-1),"TOP"),("LEFTPADDING",(0,0),(-1,-1),0),("RIGHTPADDING",(0,0),(-1,-1),0),("TOPPADDING",(0,0),(-1,-1),0),("BOTTOMPADDING",(0,0),(-1,-1),1)]))
        _anchor = Paragraph(f'<a name="auto-{i+1:02d}"/>', styles["sub"])
        _back = Paragraph('<a href="#overzicht" color="#1A5CAA"><u>Terug naar overzicht</u></a>', styles["back"])
        story.append(KeepTogether([_anchor,photo,Spacer(1,2*mm),head,Spacer(1,1*mm),specs,Spacer(1,1*mm),_back,Spacer(1,3*mm)]))
        if i%2==1 and i<len(rows)-1:
            story.append(PageBreak())
            story.append(page_header(with_subtitle=False)); story.append(Spacer(1,3*mm))
    def _on_page(canvas, doc): header_footer(canvas, doc, total_pages=total_pages, logo_path=logo_path)
    doc.build(story, onFirstPage=_on_page, onLaterPages=_on_page)
    global LAST_PAGES; LAST_PAGES=doc.page
    return skipped
