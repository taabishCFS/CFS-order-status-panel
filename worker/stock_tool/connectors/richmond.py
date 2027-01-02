"""
connectors/richmond.py
-----------------------
Fetcher for Richmond Interiors (brand id 212).

Unlike every other connector, there's no login and no downloadable file —
Richmond gave us a single stock-feed API URL directly. It returns a JSON
array covering their whole current stock feed in one call (the numeric
ID in the URL path is not a product ID, it's part of the feed's own
address — confirmed with the user), each item carrying far more fields
(dimensions, multilingual descriptions, images, packaging...) than we
need.

Two fields need converting before they're usable, and that's done HERE
rather than downstream in the mapping layer, because the headless
scheduler path (process_brand.py) doesn't run any per-brand transform
step the way the interactive app's FORCED_MAPPING_BRANDS does — so any
supplier-specific parsing has to live in the connector itself to work
both ways (same fix pattern as the Actona stale-date issue: don't let a
per-brand quirk depend on which pipeline happens to run it):

  - "lastAvailableStock" isn't a clean number — it comes back as "0",
    "> 10" or "< 10" — so no numeric "on hand" quantity is produced;
    "StockIndicator" (a clean "0"/"1") drives in/out status directly
    instead, the same way the pipeline already handles other suppliers
    that only give a status, not a count.
  - "Available from Week" is an ISO year-week ("2026-37"), not a date.
    Converted here to the Monday of that week, DD-MM-YYYY, to match
    every other supplier's date convention.

Match key: "Product code" is set from eanCode (barcode), not itemCode —
Richmond's itemCode uses two different formats side by side in the same
feed (legacy codes like "6505 BLACK" next to newer pure-numeric codes
like "210296" in "itemCodeNew"), so EAN is the more reliable, stable
join key against Froogle. If EAN turns out not to be what CFS's Froogle
export uses for Richmond, the existing detect_match_column() logic will
show a low match rate rather than silently matching wrong rows — remap
mappings/richmond.json to itemCode/itemCodeNew instead if so.

Run directly to test:
    python connectors/richmond.py
"""

import sys
from datetime import date
from pathlib import Path

import requests
import pandas as pd

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from connectors.base import FetchError, save_incoming
else:
    from .base import FetchError, save_incoming

BRAND_ID = 212
BRAND_NAME = "Richmond Interiors"
BRAND_SLUG = "richmond"
FREQUENCY_DAYS = 15

# Given directly by Richmond as the stock feed endpoint — no login. If
# Richmond ever reissues the token, update the URL here.
FEED_URL = "https://www.richmondinteriors.nl/api/v1/products/details/153586/f69e86fb12351dfe441d709756afaab8"

HEADERS = {"User-Agent": "Mozilla/5.0"}


def _week_to_date(value) -> str:
    """
    Convert an ISO "YYYY-WW" value (e.g. "2026-37") to the Monday of
    that week, formatted DD-MM-YYYY to match every other supplier's
    date convention. Returns "" if it can't be parsed (blank, missing,
    malformed, or an out-of-range week number).
    """
    if not value or not isinstance(value, str) or "-" not in value:
        return ""
    parts = value.strip().split("-")
    if len(parts) != 2:
        return ""
    try:
        year, week = int(parts[0]), int(parts[1])
        monday = date.fromisocalendar(year, week, 1)
        return monday.strftime("%d-%m-%Y")
    except (ValueError, TypeError):
        return ""


def _parse_items(items: list) -> pd.DataFrame:
    rows = []
    for item in items:
        rows.append({
            "Item Code":            item.get("itemCode", ""),
            "Item Code New":        item.get("itemCodeNew", ""),
            "EAN":                  item.get("eanCode", ""),
            "Description":          item.get("description", ""),
            "Stock Text":           item.get("lastAvailableStock", ""),
            "Stock Indicator":      item.get("StockIndicator", ""),
            "inOutStock":           "In Stock" if str(item.get("StockIndicator", "")).strip() == "1" else "Out of Stock",
            "Next Available Date":  _week_to_date(item.get("Available from Week", "")),
        })
    return pd.DataFrame(rows)


def fetch() -> Path:
    try:
        resp = requests.get(FEED_URL, headers=HEADERS, timeout=30)
        resp.raise_for_status()
    except requests.RequestException as e:
        raise FetchError(f"Richmond Interiors feed request failed: {e}")

    try:
        items = resp.json()
    except ValueError as e:
        raise FetchError(f"Richmond Interiors feed did not return valid JSON: {e}")

    if not isinstance(items, list) or not items:
        raise FetchError(
            f"Richmond Interiors feed returned no usable products "
            f"(got: {type(items).__name__})."
        )

    df = _parse_items(items)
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
