"""
connectors/annaghmore.py
-------------------------
Fetcher for Annaghmore (brand id 22).

Flow:
  1. POST login to /trade/login (fields: email_txt, password_txt)
  2. GET /trade/downloads
  3. Find the "STOCK LEVELS" download link
  4. Download the file, convert to CSV, save to incoming/annaghmore/

Run directly to test:
    python connectors/annaghmore.py
"""

import sys
import re
from datetime import datetime
from pathlib import Path

import requests
from bs4 import BeautifulSoup

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from connectors.base import FetchError, load_credentials, save_incoming, to_csv
else:
    from .base import FetchError, load_credentials, save_incoming, to_csv

BRAND_ID   = 22
BRAND_NAME = "Annaghmore"
BRAND_SLUG = "annaghmore"
FREQUENCY_DAYS = 7

BASE_URL      = "https://trade.annaghmoreagencies.com"
LOGIN_URL     = f"{BASE_URL}/trade/login"
DOWNLOADS_URL = f"{BASE_URL}/trade/downloads"

HEADERS = {"User-Agent": "Mozilla/5.0"}


def fetch() -> Path:
    creds = load_credentials(BRAND_SLUG)
    session = requests.Session()
    session.headers.update(HEADERS)

    # --- Login ---
    login_payload = {
        "email_txt":    creds["username"],
        "password_txt": creds["password"],
    }
    resp = session.post(LOGIN_URL, data=login_payload, timeout=30)
    resp.raise_for_status()

    if "log out" not in resp.text.lower() and "logout" not in resp.text.lower():
        raise FetchError(
            "Annaghmore login failed — check credentials in secrets.json "
            "or the site may have changed its login flow."
        )

    # --- Downloads page ---
    resp = session.get(DOWNLOADS_URL, timeout=30)
    resp.raise_for_status()

    soup = BeautifulSoup(resp.text, "html.parser")
    # Find the NEWEST "STOCK LEVELS <DDMMYY>" download.
    # Annaghmore leaves older stock files on the page, so the first match is
    # not the newest — 'STOCK LEVELS 261026' sits above 'STOCK LEVELS 111126'.
    # Read the date out of each candidate and take the latest. Anything with
    # no readable date falls back to page order, where newer files appear last.
    def _candidate(a):
        row = a.find_parent(["tr", "li", "div"])
        text = " ".join(filter(None, [
            a.get_text(" ", strip=True),
            row.get_text(" ", strip=True) if row is not None else "",
        ])).upper()
        if "STOCK" not in text or "LEVEL" not in text:
            return None
        for digits in re.findall(r"\d{6}", text) + re.findall(r"\d{6}", a["href"]):
            try:
                return datetime.strptime(digits, "%d%m%y"), text
            except ValueError:
                continue
        return None, text

    candidates = []
    for pos, a in enumerate(soup.find_all("a", href=True)):
        found = _candidate(a)
        if found is None:
            continue
        when, text = found
        candidates.append((when, pos, a["href"], text))

    if not candidates:
        raise FetchError(
            "Could not find a 'STOCK LEVELS' download link on "
            f"{DOWNLOADS_URL} — the page layout may have changed."
        )

    dated = [c for c in candidates if c[0] is not None]
    when, _pos, download_link, text = (
        max(dated, key=lambda c: (c[0], c[1])) if dated else candidates[-1]
    )
    print(f"  Annaghmore: {len(candidates)} stock file(s) listed, using "
          f"{when.strftime('%d-%m-%Y') if when else 'the last one on the page'}.")

    if not download_link.startswith("http"):
        download_link = BASE_URL + "/" + download_link.lstrip("/")

    # --- Download the file ---
    resp = session.get(download_link, timeout=60)
    resp.raise_for_status()

    content = resp.content
    if not content:
        raise FetchError("Stock file download returned empty content.")

    # Work out the filename from Content-Disposition or the URL
    cd = resp.headers.get("Content-Disposition", "")
    if "filename=" in cd:
        filename = cd.split("filename=")[-1].strip().strip('"\'')
    else:
        filename = download_link.split("/")[-1].split("?")[0] or "annaghmore_stock.csv"

    # Convert to CSV whatever format came back
    csv_content = to_csv(content, filename)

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
