"""
connectors/universal_furniture.py
Fetcher for Universal Furniture / World Furniture (brand id 296).
Uses Playwright — WordPress blocks plain requests with 403.
"""
import sys
import tempfile
from pathlib import Path

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from connectors.base import FetchError, load_credentials, save_incoming, to_csv
else:
    from .base import FetchError, load_credentials, save_incoming, to_csv

BRAND_ID = 296
BRAND_NAME = "Universal Furniture (World Furniture)"
BRAND_SLUG = "universal_furniture"
FREQUENCY_DAYS = 7

BASE_URL   = "https://world-furniture.biz"
LOGIN_URL  = f"{BASE_URL}/wp-login.php"
PORTAL_URL = f"{BASE_URL}/world-furniture-stock-portal/"


def fetch() -> Path:
    try:
        from playwright.sync_api import sync_playwright, TimeoutError as PWTimeout
    except ImportError:
        raise FetchError("Run: pip install playwright && playwright install chromium")

    creds = load_credentials(BRAND_SLUG)

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(accept_downloads=True)
        page    = context.new_page()

        page.goto(LOGIN_URL, wait_until="networkidle", timeout=30000)
        page.wait_for_timeout(1000)

        page.fill("input[name='log']", creds["username"])
        page.fill("input[name='pwd']", creds["password"])
        page.press("input[name='pwd']", "Enter")
        page.wait_for_load_state("networkidle", timeout=15000)

        if "stock portal" not in page.title().lower() and "logout" not in page.content().lower():
            raise FetchError("Universal Furniture login failed — check credentials in secrets.json.")

        # Go to stock portal if not already there
        if "stock-portal" not in page.url:
            page.goto(PORTAL_URL, wait_until="networkidle", timeout=30000)

        page.wait_for_timeout(2000)

        # Find the CSV download link
        download_link = None
        for a in page.query_selector_all("a"):
            href = a.get_attribute("href") or ""
            txt  = a.inner_text().strip()
            if href.lower().endswith(".csv") or ".csv" in href.lower():
                download_link = href
                break
            if ("view" in txt.lower() or "download" in txt.lower()) and "stock" in txt.lower():
                download_link = href
                break

        if not download_link:
            raise FetchError(f"Could not find CSV link on {PORTAL_URL}.")

        if not download_link.startswith("http"):
            download_link = BASE_URL + "/" + download_link.lstrip("/")

        # Download via requests using Playwright cookies
        import requests
        cookies = {c["name"]: c["value"] for c in context.cookies()}
        browser.close()

        resp = requests.get(download_link, cookies=cookies, timeout=60,
                           headers={"User-Agent": "Mozilla/5.0"})
        resp.raise_for_status()

        filename = download_link.split("/")[-1].split("?")[0] or "universal_furniture_stock.csv"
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
