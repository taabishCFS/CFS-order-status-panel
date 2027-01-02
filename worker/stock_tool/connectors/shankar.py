"""
connectors/shankar.py
Fetcher for Shankar Enterprises (brand id 79).

The stock feed is a public URL with a secret token baked in — no login
needed at all. (Old script had wrong domain too: portal.shankaruk.com
should be portal.shankar.uk.com, but turns out we don't even need the
portal login flow since this feed URL works standalone.)
"""
import sys
from pathlib import Path
import requests

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from connectors.base import FetchError, save_incoming, to_csv
else:
    from .base import FetchError, save_incoming, to_csv

BRAND_ID = 79
BRAND_NAME = "Shankar Enterprises"
BRAND_SLUG = "shankar"
FREQUENCY_DAYS = 1  # Next Day supplier

STOCK_URL = "https://be.shankar.uk.com/api/supplier/feeds/0QbAIqXanJjPErFUFNIp/products/1/feed1.csv"
HEADERS   = {"User-Agent": "Mozilla/5.0"}


def fetch() -> Path:
    resp = requests.get(STOCK_URL, headers=HEADERS, timeout=30)
    resp.raise_for_status()

    content = resp.content
    if not content or len(content) < 50:
        raise FetchError(f"Shankar stock file empty ({len(content)} bytes).")

    return save_incoming(BRAND_SLUG, to_csv(content, "shankar_stock.csv"), ext="csv")


if __name__ == "__main__":
    try:
        path = fetch()
        lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
        print(f"✅ {BRAND_NAME} — {path.name} ({path.stat().st_size:,} bytes, {len(lines)} lines)")
        print(f"   Header: {lines[0] if lines else '(empty)'}")
    except FetchError as e:
        print(f"❌ {e}")
        sys.exit(1)
