"""
connectors/bombay.py
Fetcher for Bluebone (Bombay) — brand id 291.

The stock feed is a completely public CSV download — no login, no
browser, just a plain GET request:

    https://zigzag.zzcgroup.co.uk/3/report/report_json.php?company_code=BLUEBONE&id=1&csv=true

Found via the "Stock CSV Download" link on Bluebone's trade portal
(Data House / zzcgroup platform — worth checking if other suppliers
on the same platform have an equivalent report_json.php link with a
different company_code, since this pattern may repeat).

The raw CSV's header row is unhelpfully ambiguous — three of the five
columns are literally all named "product":

    product,product,stock,product,stock_location

By position, they're actually: SKU, Title, Quantity, an always-0
column (unclear purpose — possibly "on order", empty in every row seen
so far), and warehouse location. This connector relabels them clearly
before saving, rather than passing the confusing raw headers through
to the app's column-mapping step.

No restock/due-date info is present in this feed at all — just SKU,
title, quantity, and location.
"""
import sys
from pathlib import Path

import pandas as pd
import requests

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from connectors.base import FetchError, save_incoming
else:
    from .base import FetchError, save_incoming

BRAND_ID = 291
BRAND_NAME = "Bluebone (Bombay)"
BRAND_SLUG = "bombay"
FREQUENCY_DAYS = 7

STOCK_URL = "https://zigzag.zzcgroup.co.uk/3/report/report_json.php"
PARAMS = {"company_code": "BLUEBONE", "id": "1", "csv": "true"}
HEADERS = {"User-Agent": "Mozilla/5.0"}


def fetch() -> Path:
    resp = requests.get(STOCK_URL, params=PARAMS, headers=HEADERS, timeout=30)
    resp.raise_for_status()

    content = resp.content
    if not content or len(content) < 100:
        raise FetchError(f"Bluebone stock file empty ({len(content)} bytes).")

    import io
    df = pd.read_csv(io.BytesIO(content))

    if len(df.columns) != 5:
        raise FetchError(
            f"Bluebone CSV has {len(df.columns)} columns, expected 5 — "
            f"the feed's layout may have changed. Columns seen: {list(df.columns)}"
        )

    df.columns = ["SKU", "Title", "Quantity", "OnOrder", "Location"]
    df["Stock Status"] = df["Quantity"].apply(lambda q: "In Stock" if q > 0 else "Out of Stock")

    out_content = df.to_csv(index=False).encode()
    return save_incoming(BRAND_SLUG, out_content, ext="csv")


if __name__ == "__main__":
    try:
        path = fetch()
        lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
        print(f"✅ {BRAND_NAME} — {path.name} ({path.stat().st_size:,} bytes, {len(lines)} lines)")
        print(f"   Header: {lines[0] if lines else '(empty)'}")
    except FetchError as e:
        print(f"❌ {e}")
        sys.exit(1)
