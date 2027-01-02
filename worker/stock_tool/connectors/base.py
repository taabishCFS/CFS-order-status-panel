"""
connectors/base.py
-------------------
Shared helpers for per-supplier fetch connectors.

Every connector saves its raw download into incoming/<brand_slug>/,
both as a dated file (kept for history) and as latest.<ext> (always
the most recent successful pull). The Streamlit app will eventually
read from latest.<ext> instead of waiting for a manual upload.
"""

import io
import json
import re
from datetime import date
from pathlib import Path

import pandas as pd

import os
# STOCK_DATA_DIR (set per user by the web app) keeps each user's downloads
# and credentials separate. Unset = original desktop behaviour.
_DATA_DIR = Path(os.environ.get("STOCK_DATA_DIR") or Path(__file__).resolve().parent.parent)
INCOMING_DIR = _DATA_DIR / "incoming"
SECRETS_FILE = _DATA_DIR / "secrets.json"


class FetchError(Exception):
    """Raised when a connector can't get a usable file from a supplier."""
    pass


def load_credentials(brand_slug: str) -> dict:
    if not SECRETS_FILE.exists():
        raise FetchError(
            f"secrets.json not found at {SECRETS_FILE}. "
            f"Copy secrets.example.json to secrets.json and fill in '{brand_slug}'."
        )
    try:
        data = json.loads(SECRETS_FILE.read_text())
    except json.JSONDecodeError as e:
        raise FetchError(f"secrets.json is not valid JSON: {e}")
    creds = data.get(brand_slug)
    if not creds:
        raise FetchError(f"No credentials entry for '{brand_slug}' in secrets.json.")
    return creds


def to_csv(content: bytes, filename: str) -> bytes:
    """
    Convert any downloaded file (CSV, XLS, XLSX, PDF) to CSV bytes.
    Falls back to returning the raw content if format is unrecognised.
    """
    ext = Path(filename).suffix.lower()

    if ext == ".csv":
        return content

    if ext in (".xlsx", ".xls"):
        df = pd.read_excel(io.BytesIO(content), engine="openpyxl" if ext == ".xlsx" else "xlrd")
        return df.to_csv(index=False).encode()

    if ext == ".pdf":
        try:
            import pdfplumber
            all_rows = []
            with pdfplumber.open(io.BytesIO(content)) as pdf:
                for page in pdf.pages:
                    tables = page.extract_tables()
                    for table in tables:
                        all_rows.extend(table)
            if not all_rows:
                raise FetchError(f"Could not extract any table data from PDF: {filename}")
            df = pd.DataFrame(all_rows[1:], columns=all_rows[0])
            return df.to_csv(index=False).encode()
        except ImportError:
            raise FetchError("PDF detected but pdfplumber not installed. Run: pip install pdfplumber")

    # Unknown format — just return as-is and let the user deal with it
    return content


def slugify(text: str) -> str:
    text = text.strip().lower()
    text = re.sub(r"[^\w]+", "_", text)
    return re.sub(r"_+", "_", text).strip("_")


def save_incoming(brand_slug: str, content: bytes, ext: str = "csv") -> Path:
    """
    Save a freshly-fetched file for a brand.

    Writes both:
      incoming/<brand_slug>/<brand_slug>_<YYYY-MM-DD>.<ext>   (history)
      incoming/<brand_slug>/latest.<ext>                       (always current)

    Returns the path to the dated file.
    """
    folder = INCOMING_DIR / brand_slug
    folder.mkdir(parents=True, exist_ok=True)

    dated_path = folder / f"{brand_slug}_{date.today().isoformat()}.{ext}"
    dated_path.write_bytes(content)

    latest_path = folder / f"latest.{ext}"
    latest_path.write_bytes(content)

    return dated_path
