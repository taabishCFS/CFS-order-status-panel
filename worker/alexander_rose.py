"""Alexander Rose (brand 264): the stock list is a PDF with SKU, barcode, description and a "stock due date" column that holds words
(IN STOCK, LOW STOCK, OUT OF STOCK, MADE TO ORDER, DISC - code, a month, a year or a date). Ported unchanged in behaviour from the old stock tool's
extract_alexander_rose_pdf + parse_qualitative_stock_status, without pandas. Returns the standard rows: Product code, on hand, inOutStock, Next Available Date."""
import calendar
import io
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "stock_tool"))
from utils.date_normaliser import MONTHS, _guess_year, normalise_date  # noqa: E402

SKU_MAX, BARCODE_MAX, DESC_MAX = 110, 250, 440  # x positions of the PDF's columns
TOLERANCE = 3  # words whose tops are this close are one row
DISC = re.compile(r"^DISC(ONTINUED)?\b", re.IGNORECASE)


def extract_rows(pdf_path):
    """[(sku, status text)] by word positions (pdfplumber's own table finder merges several products into one row on small sections)."""
    import pdfplumber
    rows = []
    with pdfplumber.open(pdf_path) as pdf:
        for page in pdf.pages:
            words = sorted(page.extract_words(), key=lambda w: w["top"])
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
            for line in lines:
                sku, status = [], []
                for w in sorted(line, key=lambda w: w["x0"]):
                    if w["x0"] < SKU_MAX:
                        sku.append(w["text"])
                    elif w["x0"] >= DESC_MAX:
                        status.append(w["text"])
                code, state = " ".join(sku).strip(), " ".join(status).strip()
                if not code or not state or code.upper() == "SKU":
                    continue  # blank row, a category title, or a repeated header
                rows.append((code, state))
    return rows


def parse_status(value):
    """(inOutStock, next date DD-MM-YYYY or '') for one stock due date cell."""
    text = str(value or "").strip()
    if not text:
        return "", ""
    upper = text.upper()
    if DISC.match(upper):
        return "DISCONTINUED", ""
    if upper in ("MADE TO ORDER", "LOW STOCK", "IN STOCK"):
        return "IN STOCK", ""
    if upper == "OUT OF STOCK":
        return "OUT OF STOCK", ""
    month = MONTHS.get(text.lower().strip())
    if month:
        year = _guess_year(month)
        return "OUT OF STOCK", f"{calendar.monthrange(year, month)[1]:02d}-{month:02d}-{year}"
    if re.fullmatch(r"(19|20)\d{2}", upper):
        return "OUT OF STOCK", f"20-01-{upper}"  # a bare year: CFS reads it as 20 January
    date = normalise_date(text)
    return "OUT OF STOCK", date  # unknown wording cannot mean sellable: out of stock, row kept


def standard_rows(pdf_path):
    out = []
    for code, state in extract_rows(pdf_path):
        status, date = parse_status(state)
        out.append([code, "", status, date])
    return out
