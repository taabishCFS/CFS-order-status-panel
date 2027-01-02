"""
connectors/baumhaus.py
Fetcher for Baumhaus Furniture / Broadway (brand id 1).
Login: portal.baumhaus.co.uk/account
Fields (confirmed via inspector): username, password, action (submit, empty value)
After login: find Stock Level Feeds link → download CSV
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

BRAND_ID = 1
BRAND_NAME = "Baumhaus Furniture (Broadway)"
BRAND_SLUG = "baumhaus"
FREQUENCY_DAYS = 7

BASE_URL  = "https://portal.baumhaus.co.uk"
LOGIN_URL = f"{BASE_URL}/account"
HEADERS   = {"User-Agent": "Mozilla/5.0"}


def fetch() -> Path:
    creds = load_credentials(BRAND_SLUG)
    session = requests.Session()
    session.headers.update(HEADERS)

    # GET first to establish session cookies
    resp = session.get(LOGIN_URL, timeout=30)
    resp.raise_for_status()
    soup = BeautifulSoup(resp.text, "html.parser")

    # Target the login form specifically (the one that has a password field)
    login_form = None
    for form in soup.find_all("form"):
        if form.find("input", {"type": "password"}):
            login_form = form
            break

    if not login_form:
        raise FetchError("Could not find login form on Baumhaus portal.")

    # Collect all hidden fields from the login form
    payload = {}
    for inp in login_form.find_all("input"):
        if inp.get("name"):
            payload[inp["name"]] = inp.get("value", "")

    # Set credentials — action submit button has empty value, keep it as-is
    payload["username"] = creds["username"]
    payload["password"] = creds["password"]

    # Post to same page (form action is None = posts to current URL).
    # Use resp.url (the final URL after following the /account -> /login
    # redirect) rather than a hardcoded guess, so we don't POST to a URL
    # that itself 302-redirects and silently drops the credentials.
    form_action = login_form.get("action")
    post_url = (BASE_URL + "/" + form_action.lstrip("/")) if form_action else resp.url

    resp = session.post(post_url, data=payload, timeout=30)
    resp.raise_for_status()

    if "logout" not in resp.text.lower() and "log out" not in resp.text.lower():
        raise FetchError("Baumhaus login failed — check credentials in secrets.json.")

    # The actual "CSV" button under the Stock Level Feeds tab links directly
    # to /gen_file — that IS the stock feed export endpoint. (The /hcsv?CardCode=...
    # link found on the default page load is a different button — the Account
    # History "Export To Excel" ledger export — and is not what we want here.)
    resp = session.get(
        f"{BASE_URL}/gen_file",
        headers={"Referer": f"{BASE_URL}/account"},
        timeout=30,
    )
    resp.raise_for_status()

    cd = resp.headers.get("Content-Disposition", "")
    filename = cd.split("filename=")[-1].strip().strip('"\'') if "filename=" in cd else "baumhaus_stock.csv"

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
