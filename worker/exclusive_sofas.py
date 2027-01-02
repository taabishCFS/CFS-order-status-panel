"""Exclusive Sofas and Chairs (brand 307): the list is a PDF lead time statement with NO product codes: name | lead time | notes.
Ported from the old stock tool (extract_leadtime_table, parse_weeks, resolve_status) without pandas. Each row becomes a standard row whose
Product code is "name:<the row's name>": the app matches those names to the brand's Shopify products (app/stock/stock-name-match.js).
Status: up to IN_STOCK_WEEK_THRESHOLD weeks is in stock, longer is out of stock; a row whose weeks cannot be read is left out."""
import re

IN_STOCK_WEEK_THRESHOLD = 6  # the old tool's flat rule; the app sends the Supplier master's "In Stock Up To (Weeks)" instead when it is set
NAME_MAX, LEAD_MAX = 200, 300  # x positions of the PDF's columns
TOLERANCE = 3
WEEKS = re.compile(r"(\d+)\s*(?:-\s*(\d+))?\s*WEEKS?\b", re.IGNORECASE)


def parse_weeks(lead_time, notes=""):
    """Worst-case weeks from '1 - 2 WEEKS' / '8 WEEKS'; 'VARIOUS' looks in the notes ('PLEASE QUOTE 8 WEEKS'); None when nothing is readable."""
    text = (lead_time or "").strip()
    source = notes or "" if text.upper() == "VARIOUS" else text
    m = WEEKS.search(source)
    if not m:
        return None
    lo = int(m.group(1))
    return max(lo, int(m.group(2))) if m.group(2) else lo


def resolve_status(weeks, threshold=IN_STOCK_WEEK_THRESHOLD):
    if weeks is None:
        return ""
    return "IN STOCK" if weeks <= threshold else "OUT OF STOCK"


def extract_table(pdf_path):
    """[{name, lead_time, notes}] from the first page, by word positions."""
    import pdfplumber
    with pdfplumber.open(pdf_path) as pdf:
        words = sorted(pdf.pages[0].extract_words(), key=lambda w: w["top"])
    lines, current, top = [], [], None
    for w in words:
        if top is None or abs(w["top"] - top) <= TOLERANCE:
            current.append(w)
            top = w["top"] if top is None else top
        else:
            lines.append(current)
            current, top = [w], w["top"]
    if current:
        lines.append(current)
    rows = []
    for line in lines:
        name, lead, notes = [], [], []
        for w in sorted(line, key=lambda w: w["x0"]):
            (name if w["x0"] < NAME_MAX else lead if w["x0"] < LEAD_MAX else notes).append(w["text"])
        n, l, o = " ".join(name).strip(), " ".join(lead).strip(), " ".join(notes).strip()
        if n and l:
            rows.append({"name": n, "lead_time": l, "notes": o})
    return rows


def standard_rows_from(table, threshold=IN_STOCK_WEEK_THRESHOLD):
    out = []
    for r in table:
        status = resolve_status(parse_weeks(r["lead_time"], r["notes"]), threshold)
        if status:
            out.append([f"name:{r['name']}", "", status, ""])
    return out


def standard_rows(pdf_path, threshold=IN_STOCK_WEEK_THRESHOLD):
    return standard_rows_from(extract_table(pdf_path), threshold)
