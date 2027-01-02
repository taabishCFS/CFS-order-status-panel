"""The scraped suppliers (CFS ScraperX): Dutch Imports, House Nordic, J-Line by Jolipa, Livingfurn, Garden Trading, Libra Interiors.

`scrape_file(job)` runs the ScraperX fast scraper for the supplier in a temporary folder (its login written there, removed afterwards), then
`standardise()` turns the workbook it makes into the standard stock CSV the app reads: Product code, on hand, inOutStock, Next Available Date.
Richmond Interiors is also in ScraperX but has an old-tool connector (fetch.py), which stays in use."""
import csv
import datetime as dt
import io
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "stock_tool"))
from utils.date_normaliser import normalise_date  # noqa: E402

SCRAPERX = HERE / "scraperx"
TIMEOUT_SECONDS = 1500
STANDARD = ["Product code", "on hand", "inOutStock", "Next Available Date"]

# Supplier master brand id -> ScraperX brand key. Garden Trading and Libra Interiors have no id here yet, so they are also found by name.
BRAND_IDS = {329: "dutch_imports", 335: "house_nordic", 363: "jolipa", 364: "living_furn"}
NAME_WORDS = {"garden trading": "garden_trading", "libra": "libra_interiors", "dutch imports": "dutch_imports", "house nordic": "house_nordic", "jolipa": "jolipa", "livingfurn": "living_furn"}

# brand -> the workbook's columns: code, quantity, status, and the columns a next date may be in (first one with a date wins).
COLUMNS = {
    "dutch_imports": {"code": "SKU", "qty": None, "status": "Stock Status", "dates": ["Next Available", "Restock Date"]},
    "house_nordic": {"code": "SKU", "qty": "Qty", "status": "Stock Status", "dates": ["Next Delivery Date"]},
    "jolipa": {"code": "SKU", "qty": None, "status": "Stock Status", "dates": ["Back in Stock Date", "Restock Dates", "Restock Week"]},
    "living_furn": {"code": "SKU", "qty": "Qty", "status": "Stock Status", "dates": []},
    "garden_trading": {"code": "SKU", "qty": "In Stock Qty", "status": "Stock Status", "dates": ["Expected Back Date"]},
    "libra_interiors": {"code": "SKU", "qty": "In Stock Qty", "status": "Stock Status", "dates": ["Expected Back Date"]},
}


class ScrapeFailed(Exception):
    pass


def brand_key(job: dict):
    key = BRAND_IDS.get(int(job.get("brandId") or 0))
    if key:
        return key
    name = str(job.get("name") or "").lower()
    return next((k for w, k in NAME_WORDS.items() if w in name), None)


def _qty(value):
    """+100 -> 100, '6' -> 6, 3.0 -> 3, anything else -> None."""
    m = re.fullmatch(r"\s*\+?(\d+)(?:\.0+)?\s*", "" if value is None else str(value))
    return int(m.group(1)) if m else None


def _week_monday(week: int, today: dt.date):
    year = today.year
    try:
        day = dt.date.fromisocalendar(year, week, 1)
        if day < today - dt.timedelta(days=60):
            day = dt.date.fromisocalendar(year + 1, week, 1)
        return day
    except ValueError:
        return None


def _date(value, today):
    if value is None or str(value).strip() == "":
        return ""
    if isinstance(value, (dt.datetime, dt.date)):
        d = value.date() if isinstance(value, dt.datetime) else value
        return d.strftime("%d-%m-%Y")
    text = re.sub(r"(\d{1,2})\.\s*([A-Za-z]{3,})", r"\1 \2", str(value).strip())  # "8. Jan 2027" -> "8 Jan 2027"
    week = re.fullmatch(r"(?:week\s*)?(\d{1,2})", text, re.I)
    if week:
        d = _week_monday(int(week.group(1)), today)
        return d.strftime("%d-%m-%Y") if d else ""
    return normalise_date(text)


def status_of(text, qty, today):
    """(inOutStock, on hand, date from the wording) from a website's stock wording. 'In stock in week 8' means not in stock yet: due in that week."""
    t = str(text or "").strip()
    low = t.lower()
    m = re.search(r"in stock in week\s*(\d{1,2})", low)
    if m:
        d = _week_monday(int(m.group(1)), today)
        return "OUT OF STOCK", 0, d.strftime("%d-%m-%Y") if d else ""
    m = re.fullmatch(r"(\d+)\s+in stock", low)
    if m:
        return "IN STOCK", int(m.group(1)), ""
    if any(w in low for w in ("out of stock", "sold out", "not available", "unavailable", "no stock", "discontinued")):
        return "OUT OF STOCK", 0 if qty is None else qty, ""
    if "low stock" in low:
        return "LOW STOCK", qty if qty is not None else "", ""
    if any(w in low for w in ("in stock", "available", "on stock")):
        return "IN STOCK", qty if qty is not None else "", ""
    return t.upper(), qty if qty is not None else "", ""  # the app treats anything else as out of stock


def standardise(key: str, rows, today=None):
    """rows: dicts of the workbook. Returns (csv bytes, row count). Rows without a code are skipped; a code seen twice keeps its first row."""
    today = today or dt.date.today()
    cols = COLUMNS[key]
    out, seen = [], set()
    for r in rows:
        code = str(r.get(cols["code"]) or "").strip()
        if not code or code in seen:
            continue
        seen.add(code)
        qty = _qty(r.get(cols["qty"])) if cols["qty"] else None
        status, on_hand, word_date = status_of(r.get(cols["status"]), qty, today)
        date = next((d for d in (_date(r.get(c), today) for c in cols["dates"]) if d), "") or word_date
        if status == "IN STOCK":
            date = ""
        out.append([code, on_hand, status, date])
    if not out:
        raise ScrapeFailed("The scraper finished but found no products.")
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(STANDARD)
    w.writerows(out)
    return buf.getvalue().encode("utf-8"), len(out)


def read_products(path):
    import openpyxl
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    ws = wb["Products"] if "Products" in wb.sheetnames else wb.worksheets[0]
    rows = ws.iter_rows(values_only=True)
    head = [str(h or "").strip() for h in next(rows, [])]
    out = [dict(zip(head, r)) for r in rows]
    wb.close()  # a read-only workbook keeps the file open until closed
    return out


def scrape_file(job: dict, run=subprocess.run, timeout: int = TIMEOUT_SECONDS, today=None):
    """Returns (filename, standard CSV bytes) or raises ScrapeFailed."""
    key = brand_key(job)
    if not key:
        raise ScrapeFailed("No scraper for this supplier yet.")
    creds = job.get("credentials") or {}
    if key != "libra_interiors" and not (creds.get("username") and creds.get("password")):
        raise ScrapeFailed("Save this supplier's website login on the Supplier master page.")
    with tempfile.TemporaryDirectory(prefix="scrapefetch-") as work:
        work = Path(work)
        (work / "credentials.json").write_text(json.dumps({key: {"username": creds.get("username", ""), "password": creds.get("password", "")}}), encoding="utf-8")
        output = work / f"{key}.xlsx"
        env = {**os.environ, "PYTHONIOENCODING": "utf-8", "PYTHONPATH": str(SCRAPERX), "SCRAPER_CREDENTIALS_FILE": str(work / "credentials.json"), "SCRAPER_OUTPUT_FILE": str(output), "SCRAPER_RESUME": "0"}
        try:
            res = run([sys.executable, "-m", "bulk.runner", key], cwd=str(work), capture_output=True, text=True, encoding="utf-8", errors="replace", env=env, timeout=timeout)
        except subprocess.TimeoutExpired:
            raise ScrapeFailed(f"Timed out after {timeout // 60} minutes.")
        if res.returncode != 0 or not output.exists():
            status = work / f"{key}.status.json"
            why = ""
            try:
                why = json.loads(status.read_text(encoding="utf-8")).get("failure", "")
            except Exception:
                pass
            lines = (res.stdout or "").strip().splitlines() or (res.stderr or "").strip().splitlines() or [f"exit code {res.returncode}"]
            raise ScrapeFailed((why or lines[-1])[:240])
        data, count = standardise(key, read_products(output), today)
    return f"{key}-stock.csv", data
