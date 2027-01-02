"""
connectors/timber_art_design.py
Fetcher for Timber Art Design (brand id 326).
No login required — feeds page is public.
URL: https://timberartdesignuk.com/feeds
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

BRAND_ID = 326
BRAND_NAME = "Timber Art Design"
BRAND_SLUG = "timber_art_design"
FREQUENCY_DAYS = 1

FEEDS_URL = "https://timberartdesignuk.com/feeds"
HEADERS   = {"User-Agent": "Mozilla/5.0"}


def fetch() -> Path:
    session = requests.Session()
    session.headers.update(HEADERS)

    resp = session.get(FEEDS_URL, timeout=30)
    resp.raise_for_status()
    soup = BeautifulSoup(resp.text, "html.parser")

    download_link = None
    for a in soup.find_all("a", href=True):
        txt  = a.get_text(strip=True).lower()
        href = a["href"].lower()
        if "stock" in txt and ("download" in txt or "feed" in txt):
            download_link = a["href"]
            break
        if any(ext in href for ext in [".csv", ".xlsx", ".xls"]):
            download_link = a["href"]
            break

    if not download_link:
        raise FetchError(f"Could not find stock download link on {FEEDS_URL}.")

    if not download_link.startswith("http"):
        download_link = "https://timberartdesignuk.com/" + download_link.lstrip("/")

    resp = session.get(download_link, timeout=60)
    resp.raise_for_status()

    cd = resp.headers.get("Content-Disposition", "")
    filename = cd.split("filename=")[-1].strip().strip('"\'') if "filename=" in cd else "timber_art_design_stock.csv"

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
