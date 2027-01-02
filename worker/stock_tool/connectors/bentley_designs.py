"""
connectors/bentley_designs.py
Fetcher for Bentley Designs (brand id 60).
Login: POST to /login with useremail, password, CSRF
Download: POST to /my-downloads with method=instock and method=outofstock, then merge
"""
import io
import sys
from pathlib import Path
import pandas as pd
import requests
from bs4 import BeautifulSoup

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from connectors.base import FetchError, load_credentials, save_incoming, to_csv
else:
    from .base import FetchError, load_credentials, save_incoming, to_csv

BRAND_ID = 60
BRAND_NAME = "Bentley Designs"
BRAND_SLUG = "bentley_designs"
FREQUENCY_DAYS = 15

BASE_URL     = "https://www.bentleydesigns.com"
LOGIN_URL    = f"{BASE_URL}/login"
DOWNLOAD_URL = f"{BASE_URL}/my-downloads"
HEADERS      = {"User-Agent": "Mozilla/5.0"}


def _download(session, method) -> pd.DataFrame:
    resp = session.post(DOWNLOAD_URL, data={"method": method}, timeout=60)
    resp.raise_for_status()
    cd = resp.headers.get("Content-Disposition", "")
    filename = cd.split("filename=")[-1].strip().strip('"\'') if "filename=" in cd else f"bentley_{method}.csv"
    csv_bytes = to_csv(resp.content, filename)
    return pd.read_csv(io.StringIO(csv_bytes.decode("utf-8", errors="replace")))


def fetch() -> Path:
    creds = load_credentials(BRAND_SLUG)
    session = requests.Session()
    session.headers.update(HEADERS)

    # GET downloads page to grab fresh CSRF token
    resp = session.get(DOWNLOAD_URL, timeout=30)
    resp.raise_for_status()
    soup = BeautifulSoup(resp.text, "html.parser")

    login_form = next((f for f in soup.find_all("form") if "/login" in (f.get("action") or "")), None)
    if not login_form:
        raise FetchError("Could not find login form on Bentley Designs.")

    payload = {inp["name"]: inp.get("value", "") for inp in login_form.find_all("input") if inp.get("name")}
    payload["useremail"]  = creds["username"]
    payload["password"]   = creds["password"]
    payload["rememberme"] = "yes"

    resp = session.post(LOGIN_URL, data=payload, timeout=30)
    resp.raise_for_status()

    if "logout" not in resp.text.lower():
        raise FetchError("Bentley Designs login failed — check credentials in secrets.json.")

    df_in  = _download(session, "instock")
    df_out = _download(session, "outofstock")
    merged = pd.concat([df_in, df_out], ignore_index=True)

    return save_incoming(BRAND_SLUG, merged.to_csv(index=False).encode(), ext="csv")


if __name__ == "__main__":
    try:
        path = fetch()
        lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
        print(f"✅ {BRAND_NAME} — {path.name} ({path.stat().st_size:,} bytes, {len(lines)} lines)")
        print(f"   Header: {lines[0] if lines else '(empty)'}")
    except FetchError as e:
        print(f"❌ {e}")
        sys.exit(1)
