"""
connectors/birlea.py
Fetcher for Birlea Furniture (brand id 80) + Willis & Gambier (91).

The stock CSV at STOCK_URL has no real auth — a real browser downloads it
instantly. But every automation approach that isn't a genuinely
undetectable browser gets blocked (plain requests, HTTP/2 forced, exact
header matching, curl_cffi TLS/JA3 impersonation, even Playwright-launched
Chrome in headed mode with navigator.webdriver hidden — Playwright always
injects an --enable-automation flag internally that's detectable regardless
of JS-level spoofing). undetected-chromedriver patches away the much wider
set of automation fingerprints Playwright can't touch, so we use that here.

Headless vs headed: headless mode had previously gotten blocked by this
site's protection, so headed (a real visible browser window) was used
for reliability. The downside: headed mode literally can't launch under
an unattended run with no visible desktop session (e.g. Task Scheduler
running "whether user is logged on or not") — there's nowhere for the
window to open. So this now tries headless FIRST (works unattended, and
site protections do change over time — worth re-checking rather than
assuming the old block still holds), and only falls back to headed if
headless actually gets blocked or fails. Best of both: unattended-capable
when possible, still reliable if the site really does still catch it.

Requires: pip install undetected-chromedriver
"""
import os
import re
import sys
import time
import shutil
import platform
import subprocess
import tempfile
from pathlib import Path

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from connectors.base import FetchError, save_incoming, to_csv
else:
    from .base import FetchError, save_incoming, to_csv

BRAND_ID       = 80
BRAND_NAME     = "Birlea Furniture (+ Willis & Gambier)"
BRAND_SLUG     = "birlea"
FREQUENCY_DAYS = 7

STOCK_URL = "https://birlea.com/stock/NewBirleaStockFile.csv"

DOWNLOAD_WAIT_SECONDS = 30
POLL_INTERVAL_SECONDS = 0.5


def _detect_chrome_major_version() -> int | None:
    """
    Best-effort detection of the ACTUAL installed Chrome version, so it
    can be passed explicitly to undetected-chromedriver rather than
    relying on its own auto-detection — which, on at least one real PC,
    fetched ChromeDriver v151 against an installed Chrome v150 and
    failed every single launch attempt with "This version of
    ChromeDriver only supports Chrome version 151". Clearing the driver
    cache doesn't fix this specific failure — it's not a stale cache,
    it's a fresh-but-wrong version being fetched.
    """
    version_str = None

    if platform.system() == "Windows":
        try:
            import winreg
            key = winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Google\Chrome\BLBeacon")
            version_str, _ = winreg.QueryValueEx(key, "version")
        except OSError:
            pass

    if not version_str:
        # Fallback: ask chrome.exe directly at its usual install paths
        candidates = [
            r"C:\Program Files\Google\Chrome\Application\chrome.exe",
            r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
            "/usr/bin/google-chrome",
            "/usr/bin/chromium-browser",
        ]
        for exe in candidates:
            if Path(exe).exists():
                try:
                    out = subprocess.run([exe, "--version"], capture_output=True, text=True, timeout=10)
                    version_str = out.stdout.strip()
                except Exception:
                    continue
                if version_str:
                    break

    if not version_str:
        return None

    m = re.search(r"(\d+)\.", version_str)
    return int(m.group(1)) if m else None


def _clear_driver_cache():
    """
    undetected-chromedriver caches a patched driver binary tied to the
    Chrome version it was first built against. Moving this tool to a
    different PC — with a different installed Chrome version — leaves a
    stale cached driver that fails to start (this was the "works on my PC,
    not on others" bug). Clearing the cache forces a fresh driver build
    matched to whatever Chrome version is actually installed here.
    """
    candidates = []
    if platform.system() == "Windows":
        for env_var in ("APPDATA", "LOCALAPPDATA"):
            base = os.environ.get(env_var)
            if base:
                candidates.append(Path(base) / "undetected_chromedriver")
    else:
        candidates.append(Path.home() / ".local" / "share" / "undetected_chromedriver")
        candidates.append(Path.home() / ".cache" / "undetected_chromedriver")

    for c in candidates:
        if c.exists():
            shutil.rmtree(c, ignore_errors=True)


def _build_options(tmp_download_dir: Path):
    """
    Builds a FRESH ChromeOptions object. Must be called fresh for every
    single launch attempt, never reused across retries — Selenium marks
    a ChromeOptions object as "used" after one launch attempt and raises
    "you cannot reuse the ChromeOptions object" if you try again with
    the same instance. (This was a real bug in an earlier version of
    this file's retry logic.)
    """
    import undetected_chromedriver as uc
    options = uc.ChromeOptions()
    options.add_experimental_option("prefs", {
        "download.default_directory": str(tmp_download_dir),
        "download.prompt_for_download": False,
        "download.directory_upgrade": True,
    })
    return options


def _attempt_download(headless: bool) -> bytes:
    """
    One full attempt: launch Chrome (headless or headed), trigger the
    download, poll for it, validate the content. Raises FetchError on
    any failure — caller decides whether to retry with different settings.
    """
    import undetected_chromedriver as uc

    tmp_download_dir = Path(tempfile.mkdtemp(prefix="birlea_dl_"))
    driver = None
    chrome_major = _detect_chrome_major_version()

    try:
        try:
            driver = uc.Chrome(
                options=_build_options(tmp_download_dir),
                headless=headless,
                version_main=chrome_major,  # None is fine — uc falls back to its own detection
            )
        except Exception as first_err:
            # Most common cross-PC failure: a cached driver binary built for
            # a different Chrome version than what's installed here. Clear
            # the cache and retry once with a freshly auto-detected driver
            # before giving up. Fresh ChromeOptions() built again too —
            # the first one is considered "used" after any launch attempt,
            # successful or not, and Selenium refuses to reuse it.
            _clear_driver_cache()
            try:
                driver = uc.Chrome(
                    options=_build_options(tmp_download_dir),
                    headless=headless,
                    version_main=chrome_major,
                )
            except Exception as second_err:
                mode = "headless" if headless else "headed"
                version_note = (
                    f" (detected installed Chrome major version: {chrome_major})"
                    if chrome_major else " (could not detect installed Chrome version)"
                )
                raise FetchError(
                    f"Birlea browser ({mode} mode) failed to start on this PC, "
                    f"even after clearing the cached driver{version_note}.\n"
                    f"First error: {first_err}\nRetry error: {second_err}\n"
                    "Make sure Google Chrome is installed and up to date on "
                    "this machine, then try again."
                )
        driver.set_page_load_timeout(30)

        try:
            driver.get(STOCK_URL)
        except Exception:
            # A download-triggering navigation can raise inside Selenium even
            # when the download itself succeeds — ignore and check the folder.
            pass

        # Poll the download folder for the completed file. Check that the
        # file's size has stopped changing (not just that it exists) —
        # Chrome can create the destination file an instant before it
        # finishes writing bytes to it.
        downloaded_file = None
        waited = 0.0
        last_size = -1
        stable_checks = 0
        while waited < DOWNLOAD_WAIT_SECONDS:
            candidates = [f for f in tmp_download_dir.iterdir() if not f.name.endswith(".crdownload")]
            if candidates:
                candidate = candidates[0]
                size = candidate.stat().st_size
                if size > 0 and size == last_size:
                    stable_checks += 1
                    if stable_checks >= 2:  # unchanged across 2 checks = done
                        downloaded_file = candidate
                        break
                else:
                    stable_checks = 0
                last_size = size
            time.sleep(POLL_INTERVAL_SECONDS)
            waited += POLL_INTERVAL_SECONDS

        if not downloaded_file:
            mode = "headless" if headless else "headed"
            raise FetchError(
                f"No completed file appeared in download folder after "
                f"{DOWNLOAD_WAIT_SECONDS}s ({mode} mode) — download may "
                f"have been blocked."
            )

        content = downloaded_file.read_bytes()

    finally:
        if driver is not None:
            try:
                driver.quit()
            except OSError:
                pass  # known undetected_chromedriver quirk on Windows during cleanup — harmless
        shutil.rmtree(tmp_download_dir, ignore_errors=True)

    if not content or len(content) < 100:
        raise FetchError(f"Birlea stock file empty ({len(content)} bytes).")

    preview = content[:200].lower()
    if b"<html" in preview or b"forbidden" in preview or b"426" in preview:
        raise FetchError(f"Birlea returned an error/challenge page instead of the CSV: {content[:150]}")

    return content


def fetch() -> Path:
    try:
        import undetected_chromedriver as uc  # noqa: F401 — import check only
    except ImportError:
        raise FetchError("Run: pip install undetected-chromedriver")

    try:
        content = _attempt_download(headless=True)
        print("  Birlea: headless mode worked.")
    except FetchError as headless_err:
        print(f"  Birlea: headless mode failed ({headless_err}) — retrying headed...")
        try:
            content = _attempt_download(headless=False)
            print("  Birlea: headed mode worked (headless is still blocked by this site).")
        except FetchError as headed_err:
            raise FetchError(
                "Birlea fetch failed in BOTH headless and headed mode.\n"
                f"Headless error: {headless_err}\n"
                f"Headed error: {headed_err}"
            )

    return save_incoming(BRAND_SLUG, to_csv(content, "birlea_stock.csv"), ext="csv")


if __name__ == "__main__":
    try:
        path = fetch()
        lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
        print(f"✅ {BRAND_NAME} — {path.name} ({path.stat().st_size:,} bytes, {len(lines)} lines)")
        print(f"   Header: {lines[0] if lines else '(empty)'}")
    except FetchError as e:
        print(f"❌ {e}")
        sys.exit(1)


if __name__ == "__main__":
    try:
        path = fetch()
        lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
        print(f"✅ {BRAND_NAME} — {path.name} ({path.stat().st_size:,} bytes, {len(lines)} lines)")
        print(f"   Header: {lines[0] if lines else '(empty)'}")
    except FetchError as e:
        print(f"❌ {e}")
        sys.exit(1)
