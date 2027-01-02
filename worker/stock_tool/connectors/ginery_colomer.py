"""
connectors/ginery_colomer.py
Fetcher for Ginery Colomer (brand id 330).

Public CSV, no login needed — but semicolon-delimited at the source
(columns: Id;Stock;CodigoBarras;ETA;;PVP Recomendado). Converted to
standard comma-CSV here since the rest of the pipeline expects that.
"""
import sys
import io
from pathlib import Path
import requests
import pandas as pd

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from connectors.base import FetchError, save_incoming
else:
    from .base import FetchError, save_incoming

BRAND_ID = 330
BRAND_NAME = "Ginery Colomer"
BRAND_SLUG = "ginery_colomer"
FREQUENCY_DAYS = 7

STOCK_URL = "http://www.ginerycolomer.com/Stocks/WebGyC/WebGyC.csv"
HEADERS   = {"User-Agent": "Mozilla/5.0"}


def fetch() -> Path:
    resp = requests.get(STOCK_URL, headers=HEADERS, timeout=30)
    resp.raise_for_status()

    content = resp.content
    if not content or len(content) < 50:
        raise FetchError(f"Ginery Colomer stock file empty ({len(content)} bytes).")

    # Source is semicolon-delimited — convert to standard comma-CSV
    df = pd.read_csv(io.BytesIO(content), sep=";", dtype=str)
    csv_bytes = df.to_csv(index=False).encode("utf-8")

    return save_incoming(BRAND_SLUG, csv_bytes, ext="csv")


if __name__ == "__main__":
    try:
        path = fetch()
        lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
        print(f"✅ {BRAND_NAME} — {path.name} ({path.stat().st_size:,} bytes, {len(lines)} lines)")
        print(f"   Header: {lines[0] if lines else '(empty)'}")
    except FetchError as e:
        print(f"❌ {e}")
        sys.exit(1)
