"""
connectors/indian_hub.py
Fetcher for Indian Hub (brand id 75).
Uses FTP — credentials visible on the Stock Level Feeds page.
Add ftp_host, ftp_username, ftp_password to secrets.json under "indian_hub".
"""
import ftplib
import io
import sys
from pathlib import Path

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from connectors.base import FetchError, load_credentials, save_incoming, to_csv
else:
    from .base import FetchError, load_credentials, save_incoming, to_csv

BRAND_ID = 75
BRAND_NAME = "Indian Hub"
BRAND_SLUG = "indian_hub"
FREQUENCY_DAYS = 7


def fetch() -> Path:
    creds = load_credentials(BRAND_SLUG)

    host     = creds.get("ftp_host")
    username = creds.get("ftp_username")
    password = creds.get("ftp_password")

    if not all([host, username, password]):
        raise FetchError(
            "Indian Hub requires FTP credentials in secrets.json:\n"
            '  "indian_hub": { "ftp_host": "...", "ftp_username": "...", "ftp_password": "..." }\n'
            "Find these on the Stock Level Feeds page after logging into indianhub.co.uk."
        )

    print(f"[DEBUG] host={host!r} username={username!r}")

    try:
        ftp = ftplib.FTP_TLS(host, timeout=30)
        ftp.login(username, password)
        ftp.prot_p()  # secure the data connection too, not just control
    except ftplib.all_errors as e:
        raise FetchError(f"Indian Hub FTP connection failed: {e}")

    # List files and find the most recent CSV
    try:
        files = ftp.nlst()
    except ftplib.all_errors as e:
        raise FetchError(f"Indian Hub FTP listing failed: {e}")

    csv_files = [f for f in files if f.lower().endswith(".csv")]
    if not csv_files:
        raise FetchError(f"No CSV files found on Indian Hub FTP. Files found: {files}")

    # Take the last one (most recent)
    target = sorted(csv_files)[-1]

    buf = io.BytesIO()
    try:
        ftp.retrbinary(f"RETR {target}", buf.write)
    except ftplib.all_errors as e:
        raise FetchError(f"Indian Hub FTP download failed: {e}")

    ftp.quit()
    return save_incoming(BRAND_SLUG, to_csv(buf.getvalue(), target), ext="csv")


if __name__ == "__main__":
    try:
        path = fetch()
        lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
        print(f"✅ {BRAND_NAME} — {path.name} ({path.stat().st_size:,} bytes, {len(lines)} lines)")
        print(f"   Header: {lines[0] if lines else '(empty)'}")
    except FetchError as e:
        print(f"❌ {e}")
        sys.exit(1)
