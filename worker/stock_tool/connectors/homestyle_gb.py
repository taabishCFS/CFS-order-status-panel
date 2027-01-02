"""
connectors/homestyle_gb.py
Fetcher for Homestyle GB Furniture (brand id 34).

The stock feed is a completely public Wix Velo backend function — no login
required at all. Old script had two bugs: wrong domain (homestylegb.com
instead of the real homestylegb.info) and an unnecessary login flow.
"""
import sys
from pathlib import Path
import requests

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from connectors.base import FetchError, save_incoming, to_csv
else:
    from .base import FetchError, save_incoming, to_csv

BRAND_ID = 34
BRAND_NAME = "Homestyle GB Furniture"
BRAND_SLUG = "homestyle_gb"
FREQUENCY_DAYS = 7

STOCK_URL = "https://www.homestylegb.info/_functions/stockfeed"
HEADERS   = {"User-Agent": "Mozilla/5.0"}


def fetch() -> Path:
    resp = requests.get(STOCK_URL, headers=HEADERS, timeout=30)
    resp.raise_for_status()

    content = resp.content
    if not content or len(content) < 100:
        raise FetchError(f"Homestyle GB stock file empty ({len(content)} bytes).")

    return save_incoming(BRAND_SLUG, to_csv(content, "homestyle_gb_stock.csv"), ext="csv")


if __name__ == "__main__":
    try:
        path = fetch()
        lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
        print(f"✅ {BRAND_NAME} — {path.name} ({path.stat().st_size:,} bytes, {len(lines)} lines)")
        print(f"   Header: {lines[0] if lines else '(empty)'}")
    except FetchError as e:
        print(f"❌ {e}")
        sys.exit(1)
