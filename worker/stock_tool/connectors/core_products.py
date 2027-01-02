"""
connectors/core_products.py
Fetcher for Core Products (brand id 280).
ASP.NET portal — GET login page for tokens, POST credentials,
then click Download Stock Inventory button on Catalogue page.

Login: https://www.coreproducts.co.uk/orders/login.aspx
Download: https://www.coreproducts.co.uk/Orders/User_Pages/Catalogue.aspx
"""
import sys
from pathlib import Path
import requests
from bs4 import BeautifulSoup

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from connectors.base import FetchError, load_credentials, save_incoming, to_csv
else:
    from .base import FetchError, load_credentials, save_incoming, to_csv

BRAND_ID       = 280
BRAND_NAME     = "Core Products"
BRAND_SLUG     = "core_products"
FREQUENCY_DAYS = 7

BASE_URL    = "https://www.coreproducts.co.uk"
LOGIN_URL   = f"{BASE_URL}/orders/login.aspx"
CATALOG_URL = f"{BASE_URL}/Orders/User_Pages/Catalogue.aspx"
HEADERS     = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
}


def _get_hidden(soup) -> dict:
    payload = {}
    for inp in soup.find_all("input", {"type": "hidden"}):
        if inp.get("name"):
            payload[inp["name"]] = inp.get("value", "")
    return payload


def fetch() -> Path:
    creds = load_credentials(BRAND_SLUG)
    account  = creds.get("account", creds.get("username", ""))
    username = creds.get("username", "")
    password = creds.get("password", "")

    session = requests.Session()
    session.headers.update(HEADERS)

    resp = session.get(LOGIN_URL, timeout=30)
    resp.raise_for_status()
    soup = BeautifulSoup(resp.text, "html.parser")

    payload = _get_hidden(soup)
    payload["ctl00$cphMain$txtAccountCode"]   = account
    payload["ctl00$cphMain$txtUserID"]        = username
    payload["ctl00$cphMain$txtPassword2"]     = password
    payload["ctl00$cphMain$ibLoginB2BUser.x"] = "50"
    payload["ctl00$cphMain$ibLoginB2BUser.y"] = "10"

    resp = session.post(LOGIN_URL, data=payload, timeout=30)
    resp.raise_for_status()

    if "logout" not in resp.text.lower() and "log out" not in resp.text.lower():
        raise FetchError("Core Products login failed — check account/username/password in secrets.json.")

    resp = session.get(CATALOG_URL, timeout=30)
    resp.raise_for_status()
    soup = BeautifulSoup(resp.text, "html.parser")

    pb_payload = _get_hidden(soup)
    pb_payload["__EVENTTARGET"]              = ""
    pb_payload["__EVENTARGUMENT"]            = ""
    pb_payload["ctl00$cphMain$lbDownload.x"] = "50"
    pb_payload["ctl00$cphMain$lbDownload.y"] = "10"

    resp = session.post(CATALOG_URL, data=pb_payload, timeout=60)
    resp.raise_for_status()

    cd = resp.headers.get("Content-Disposition", "")
    fname = cd.split("filename=")[-1].strip().strip('"\'') if "filename=" in cd else "core_products_stock.csv"

    if not resp.content or len(resp.content) < 50:
        raise FetchError("Core Products download returned empty file.")

    return save_incoming(BRAND_SLUG, to_csv(resp.content, fname), ext="csv")


if __name__ == "__main__":
    try:
        path = fetch()
        lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
        print(f"✅ {BRAND_NAME} — {path.name} ({path.stat().st_size:,} bytes, {len(lines)} lines)")
        print(f"   Header: {lines[0] if lines else '(empty)'}")
    except FetchError as e:
        print(f"❌ {e}")
        sys.exit(1)
