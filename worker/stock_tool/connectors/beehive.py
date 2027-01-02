"""
connectors/beehive.py
-----------------------
Fetcher for Beehive Furniture (brand id 315).

Unlike every other connector in this folder, this one needs no login and
no browser automation at all — Beehive expose a plain API export link
with the access key baked into the URL:

    https://stockfeed.netlify.app/api/export?key=<api_key>

That single GET already returns a clean, flat CSV:

    sku, stock_level, available, next_restock_date, next_restock_quantity

This feed's "sku" is the SUPPLIER's own internal code, not Froogle's real
Product Code — the two are unrelated strings. Translating sku -> Product
Code happens downstream in processors/beehive.py via a crosswalk file
(Beehive_SKU_Map.xlsx), not here — this connector's only job is fetching
the raw feed, same as every other connector's convention.

("available" is just stock_level > 0 restated as true/false — redundant
with stock_level itself, so nothing needs to be done with it.)

The API key lives in secrets.json under "beehive" -> "api_key" (never
hardcoded here — same convention as every other supplier's credentials).

Run directly to test:
    python connectors/beehive.py
"""

import sys
from pathlib import Path

import requests

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from connectors.base import FetchError, load_credentials, save_incoming, to_csv
else:
    from .base import FetchError, load_credentials, save_incoming, to_csv

BRAND_ID       = 315
BRAND_NAME     = "Beehive Furniture"
BRAND_SLUG     = "beehive"
FREQUENCY_DAYS = 7

EXPORT_URL = "https://stockfeed.netlify.app/api/export"
HEADERS    = {"User-Agent": "Mozilla/5.0"}


def fetch() -> Path:
    creds   = load_credentials(BRAND_SLUG)
    api_key = creds.get("api_key")
    if not api_key:
        raise FetchError("No 'api_key' set for 'beehive' in secrets.json.")

    resp = requests.get(EXPORT_URL, params={"key": api_key}, headers=HEADERS, timeout=60)
    resp.raise_for_status()

    content = resp.content
    if not content:
        raise FetchError("Beehive export returned empty content.")

    # Sanity check — if the key is wrong/expired this endpoint could come
    # back with an HTML error page instead of CSV; catch that explicitly
    # rather than silently saving garbage as the "stock file".
    preview = content[:300].decode("utf-8", errors="ignore").lower()
    if "sku" not in preview and ("<html" in preview or "<!doctype" in preview):
        raise FetchError(
            "Beehive export did not return CSV data — the API key in "
            "secrets.json may be wrong or expired."
        )

    # Already a clean CSV straight from the API — to_csv() is a safe
    # no-op pass-through for content that's already .csv, same as every
    # other connector's convention.
    csv_content = to_csv(content, "beehive_stock.csv")

    return save_incoming(BRAND_SLUG, csv_content, ext="csv")


if __name__ == "__main__":
    try:
        path = fetch()
        lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
        print(f"✅ Saved {path}  ({path.stat().st_size:,} bytes, {len(lines)} lines)")
        print(f"   Header: {lines[0] if lines else '(empty)'}")
    except FetchError as e:
        print(f"❌ {e}")
        sys.exit(1)
    except Exception as e:
        print(f"❌ Unexpected error: {type(e).__name__}: {e}")
        sys.exit(1)
