"""
connectors/time_living.py
Fetcher for Time Living (brand id 304).
Downloads from publicly shared OneDrive folder — no login needed.
"""
import sys
import tempfile
from pathlib import Path

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from connectors.base import FetchError, save_incoming, to_csv
else:
    from .base import FetchError, save_incoming, to_csv

BRAND_ID = 304
BRAND_NAME = "Time Living"
BRAND_SLUG = "time_living"
FREQUENCY_DAYS = 15

ONEDRIVE_URL = "https://1drv.ms/u/s!ArvDSzn0SLpkZ69WXfw5dtiOs-s?e=ABOpeR"


def fetch() -> Path:
    try:
        from playwright.sync_api import sync_playwright, TimeoutError as PWTimeout
    except ImportError:
        raise FetchError("Run: pip install playwright && playwright install chromium")

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        try:
            context = browser.new_context(accept_downloads=True)
            page    = context.new_page()

            page.goto(ONEDRIVE_URL, wait_until="networkidle", timeout=60000)
            page.wait_for_timeout(5000)

            # Find the exact text of the file name div from the page
            file_el = None
            for sel in [
                "div:text-is('Time Living Stockfeed 2025.xls')",
                "span:text-is('Time Living Stockfeed 2025.xls')",
                "div:text('Stockfeed')",
                "span:text('Stockfeed')",
            ]:
                try:
                    el = page.locator(sel).first
                    el.wait_for(state="visible", timeout=5000)
                    file_el = el
                    print(f"Found file with selector: {sel}")
                    break
                except Exception:
                    continue

            if not file_el:
                # Last resort — click using JS evaluation
                found = page.evaluate("""
                    () => {
                        const divs = Array.from(document.querySelectorAll('div, span'));
                        const el = divs.find(d => d.innerText && d.innerText.includes('Stockfeed') && d.children.length === 0);
                        if (el) { el.click(); return true; }
                        return false;
                    }
                """)
                if not found:
                    raise FetchError("Could not find Stockfeed file in OneDrive. Page may have changed.")
                page.wait_for_timeout(1500)
            else:
                file_el.click()
                page.wait_for_timeout(1500)

            # Click Download
            try:
                with page.expect_download(timeout=60000) as dl_info:
                    clicked_selector = None
                    for sel in [
                        "button[aria-label*='Download']",
                        "button:has-text('Download')",
                        "[data-automationid='downloadCommand']",
                        "[aria-label='Download']",
                        "i[data-icon-name='Download']",
                    ]:
                        try:
                            btn = page.locator(sel).first
                            if btn.is_visible(timeout=3000):
                                btn.click()
                                clicked_selector = sel
                                break
                        except Exception:
                            continue
                    if clicked_selector:
                        print(f"Clicked download button with selector: {clicked_selector}")
                    else:
                        print("No Download button matched any known selector — waiting to see if a download starts anyway.")
                download = dl_info.value
            except PWTimeout:
                raise FetchError("Could not click Download button in OneDrive toolbar (60s timeout waiting for a download to start).")

            with tempfile.NamedTemporaryFile(delete=False, suffix=".xls") as tmp:
                tmp_path = Path(tmp.name)

            download.save_as(str(tmp_path))
            content  = tmp_path.read_bytes()
            filename = download.suggested_filename or "time_living_stock.xls"
            tmp_path.unlink(missing_ok=True)
        except FetchError:
            raise
        except Exception as e:
            # Anything else (element detached, page navigated away, OneDrive UI
            # changed shape mid-run, etc.) used to escape as a raw traceback that
            # never surfaced in the app — turn it into a real, readable reason.
            raise FetchError(f"OneDrive automation failed unexpectedly ({type(e).__name__}: {e}).")
        finally:
            # Always close the browser, even on failure — otherwise a failed run
            # leaves an orphaned headless Chrome process running.
            browser.close()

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
    except Exception as e:
        # Last-resort safety net so the app never again shows a meaningless
        # progress line instead of the real reason a fetch failed.
        print(f"❌ Unexpected error: {type(e).__name__}: {e}")
        sys.exit(1)
