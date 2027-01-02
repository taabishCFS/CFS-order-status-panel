"""
connectors/furniture_to_go.py
Fetcher for Furniture To Go (brand id 188).

The login endpoint is behind Anubis (open-source anti-bot proof-of-work
challenge — plain HTTP clients get served a JS challenge page instead of
the real response). Playwright's real browser solves this automatically
just by loading the page, so we do the whole login + download flow with a
real browser rather than requests.
"""
import sys
from pathlib import Path

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from connectors.base import FetchError, load_credentials, save_incoming, to_csv
else:
    from .base import FetchError, load_credentials, save_incoming, to_csv

BRAND_ID = 188
BRAND_NAME = "Furniture To Go"
BRAND_SLUG = "furniture_to_go"
FREQUENCY_DAYS = 14

BASE_URL      = "https://furniture-to-go.co.uk"
LOGIN_URL     = f"{BASE_URL}/customer/account/login/"
DOWNLOAD_PAGE = f"{BASE_URL}/b2b-services/stock-list-to-download.html"


def fetch() -> Path:
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        raise FetchError("Run: pip install playwright && playwright install chromium")

    creds = load_credentials(BRAND_SLUG)

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(accept_downloads=True)
        page    = context.new_page()

        # Load login page — Anubis's JS challenge runs and resolves
        # automatically in a real browser, unlike plain requests which just
        # gets served the challenge page forever.
        page.goto(LOGIN_URL, wait_until="networkidle", timeout=45000)
        page.wait_for_timeout(2000)  # let Anubis's proof-of-work finish

        # Dismiss cookie consent banner if present — it intercepts clicks otherwise
        try:
            for selector in [
                "button:has-text('Accept')",
                "button:has-text('Accept all')",
                "#coiOverlay button",
                ".coi-banner__accept",
            ]:
                btn = page.query_selector(selector)
                if btn:
                    btn.click()
                    page.wait_for_timeout(500)
                    break
        except Exception:
            pass

        # Magento standard login form field IDs
        page.wait_for_selector("#email", timeout=15000)
        page.fill("#email", creds["username"])
        page.fill("#pass", creds["password"])
        page.press("#pass", "Enter")
        page.wait_for_load_state("load", timeout=20000)
        page.wait_for_timeout(3000)  # let any post-login redirects/JS settle

        if "logout" not in page.content().lower():
            browser.close()
            raise FetchError("Furniture To Go login failed — check credentials in secrets.json.")

        # Go to the stock list download page
        page.goto(DOWNLOAD_PAGE, wait_until="load", timeout=30000)
        page.wait_for_timeout(2000)

        try:
            for selector in [
                "button:has-text('Accept')",
                "button:has-text('Accept all')",
                "#coiOverlay button",
                ".coi-banner__accept",
            ]:
                btn = page.query_selector(selector)
                if btn:
                    btn.click()
                    page.wait_for_timeout(500)
                    break
        except Exception:
            pass

        # Find the "here" / download link — only consider VISIBLE elements
        # with a real href (exclude empty hrefs like heading-styled labels,
        # and javascript: pseudo-links like cookie consent toggles).
        download_link = None
        all_candidates = []
        for a in page.query_selector_all("a"):
            href = (a.get_attribute("href") or "").strip()
            txt  = a.inner_text().strip().lower()
            if not href or href.startswith("javascript:"):
                continue
            is_match = any(ext in href.lower() for ext in [".csv", ".xlsx", ".xls"]) or "here" in txt or "download" in txt
            if is_match:
                visible = a.is_visible()
                all_candidates.append((txt, href, visible))
                if visible and txt == "here" and download_link is None:
                    download_link = a  # exact "here" match — the real one

        print(f"[DEBUG] Found {len(all_candidates)} candidate link(s):")
        for txt, href, visible in all_candidates:
            print(f"[DEBUG]   visible={visible} text={txt!r} href={href!r}")

        # Fall back to first visible non-empty-href match if no exact "here" found
        if not download_link:
            for a in page.query_selector_all("a"):
                href = (a.get_attribute("href") or "").strip()
                txt  = a.inner_text().strip().lower()
                if not href or href.startswith("javascript:"):
                    continue
                if a.is_visible() and (any(ext in href.lower() for ext in [".csv", ".xlsx", ".xls"]) or "download" in txt):
                    download_link = a
                    break

        if not download_link:
            browser.close()
            raise FetchError(f"Could not find a VISIBLE stock download link on {DOWNLOAD_PAGE}. See [DEBUG] lines above for what was found.")

        # Click and capture the actual file download via Playwright's download event
        with page.expect_download(timeout=30000) as download_info:
            download_link.click(force=True)
        download = download_info.value

        tmp_path = Path(download.path())
        content = tmp_path.read_bytes()
        filename = download.suggested_filename or "furniture_to_go_stock.csv"

        browser.close()

    if not content or len(content) < 50:
        raise FetchError(f"Furniture To Go stock file empty ({len(content)} bytes).")

    return save_incoming(BRAND_SLUG, to_csv(content, filename), ext="csv")


if __name__ == "__main__":
    try:
        path = fetch()
        lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
        print(f"✅ {BRAND_NAME} — {path.name} ({path.stat().st_size:,} bytes, {len(lines)} lines)")
        print(f"   Header: {lines[0] if lines else '(empty)'}")
    except FetchError as e:
        print(f"❌ {e}")
        sys.exit(1)
