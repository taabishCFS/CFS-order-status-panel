"""
connectors/maison_reproductions.py
-----------------------------------
Fetcher for Maison Reproductions (brand id 109).

No login needed — this is a flat, publicly reachable CSV that Maison
refreshes daily at 17:00 GMT. Confirmed from their downloads page
(Information > Downloads > "Click here to download Daily CSV Product
feed"): https://www.maisonrepro.co.uk/downloads/

Run directly to test:
    python connectors/maison_reproductions.py
"""

import sys
import urllib.error
import urllib.request
from pathlib import Path

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from connectors.base import FetchError, save_incoming
else:
    from .base import FetchError, save_incoming

BRAND_ID = 109
BRAND_NAME = "Maison Reproductions"
BRAND_SLUG = "maison_reproductions"
FREQUENCY_DAYS = 7  # "Weekly" per supplier_info.xlsx
FEED_URL = "https://maisonrepro.co.uk/wp-admin/admin-ajax.php?action=wholesale_feed&platform=woocommerce&sync=true"


def fetch() -> Path:
    """
    Download the latest stock CSV and save it to incoming/maison_reproductions/.
    Returns the path to the saved (dated) file.
    """
    req = urllib.request.Request(FEED_URL, headers={"User-Agent": "Mozilla/5.0"})

    try:
        with urllib.request.urlopen(req, timeout=20) as response:
            content = response.read()
    except urllib.error.HTTPError as e:
        raise FetchError(f"Maison Reproductions feed returned HTTP {e.code} — {e.reason}")
    except urllib.error.URLError as e:
        raise FetchError(f"Could not reach Maison Reproductions feed: {e.reason}")

    if not content:
        raise FetchError("Maison Reproductions feed returned an empty response.")

    # If the URL ever changes or starts requiring login, we'd get an HTML
    # page back instead of a CSV. Catch that here rather than silently
    # saving a webpage as if it were stock data.
    head = content[:200].lstrip().lower()
    if head.startswith(b"<!doctype") or head.startswith(b"<html"):
        raise FetchError(
            "Got an HTML page back instead of a CSV — the feed URL may have "
            "changed or started requiring login. Check "
            "https://www.maisonrepro.co.uk/downloads/ manually."
        )

    return save_incoming(BRAND_SLUG, content, ext="csv")


if __name__ == "__main__":
    try:
        path = fetch()
        text = path.read_text(encoding="utf-8", errors="replace")
        line_count = text.count("\n")
        size_kb = path.stat().st_size / 1024
        print(f"✅ Saved {path}  ({size_kb:.1f} KB, ~{line_count} lines)")
        print(f"   First line: {text.splitlines()[0] if text else '(empty)'}")
    except FetchError as e:
        print(f"❌ {e}")
        sys.exit(1)
