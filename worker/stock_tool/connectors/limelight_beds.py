"""
connectors/limelight_beds.py
Fetcher for Limelight Beds (brand id 28).
Public portal at portal.360videoview.co.uk/stock — no login needed.
Download button on the page.
"""
import sys
from pathlib import Path
import requests
from bs4 import BeautifulSoup

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from connectors.base import FetchError, save_incoming, to_csv
else:
    from .base import FetchError, save_incoming, to_csv

BRAND_ID = 28
BRAND_NAME = "Limelight Beds"
BRAND_SLUG = "limelight_beds"
FREQUENCY_DAYS = 7

STOCK_URL = "https://portal.360videoview.co.uk/stock"
HEADERS   = {"User-Agent": "Mozilla/5.0"}


def fetch() -> Path:
    session = requests.Session()
    session.headers.update(HEADERS)

    resp = session.get(STOCK_URL, timeout=30)
    resp.raise_for_status()
    soup = BeautifulSoup(resp.text, "html.parser")

    download_link = None
    for a in soup.find_all("a", href=True):
        txt = a.get_text(strip=True).lower()
        href = a["href"].lower()
        if "download" in txt or any(ext in href for ext in [".csv", ".xlsx", ".xls"]):
            download_link = a["href"]
            break

    # Also check buttons that might trigger a download
    if not download_link:
        for btn in soup.find_all("button"):
            if "download" in btn.get_text(strip=True).lower():
                # May need JS — flag it
                raise FetchError(
                    "Limelight Beds download button requires JavaScript to trigger. "
                    "Check if there's a direct CSV URL by right-clicking the Download button → Copy link."
                )

    if not download_link:
        raise FetchError(f"Could not find download link on {STOCK_URL}.")

    if not download_link.startswith("http"):
        download_link = "https://portal.360videoview.co.uk/" + download_link.lstrip("/")

    resp = session.get(download_link, timeout=60)
    resp.raise_for_status()

    cd = resp.headers.get("Content-Disposition", "")
    filename = cd.split("filename=")[-1].strip().strip('"\'') if "filename=" in cd else "limelight_beds_stock.csv"

    return save_incoming(BRAND_SLUG, to_csv(resp.content, filename), ext="csv")


if __name__ == "__main__":
    try:
        path = fetch()
        lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
        print(f"✅ {BRAND_NAME} — {path.name} ({path.stat().st_size:,} bytes, {len(lines)} lines)")
        print(f"   Header: {lines[0] if lines else '(empty)'}")
    except FetchError as e:
        print(f"❌ {e}")
        sys.exit(1)
