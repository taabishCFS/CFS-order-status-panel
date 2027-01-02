"""Turns the files the app cannot read by column mapping (PDFs, old .xls, a supplier's own layout) into the standard CSV:
Product code, on hand, Next Available Date. The per-brand rules are the old stock tool's own processors, unchanged."""
import io
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "stock_tool"))

STANDARD = ["Product code", "on hand", "Next Available Date"]


class ConvertFailed(Exception):
    pass


def _csv(df) -> bytes:
    if df is None or len(df) == 0:
        raise ConvertFailed("No stock rows were found in the file.")
    return df.to_csv(index=False).encode("utf-8")


def _time_living(path):
    from processors import time_living
    return time_living.extract_stock(path)


def _country_living(path):
    from processors import country_living
    return country_living.extract_workbook(path)


def _homebrands(paths):
    from processors import homebrands
    return homebrands.extract_combined_code_qty(paths)


def _alexander_rose(path):
    import alexander_rose
    import pandas as pd
    return pd.DataFrame(alexander_rose.standard_rows(path), columns=["Product code", "on hand", "inOutStock", "Next Available Date"])


def _beehive(path):
    from processors import beehive
    if not beehive.SKU_MAP_FILE.exists():
        raise ConvertFailed("The Beehive SKU crosswalk is not on the worker. Add it as the GitHub secret BEEHIVE_SKU_MAP_B64 (the file, base64 encoded).")
    df, _unmapped = beehive.extract_stock(path)
    return df


def _exclusive_sofas(path, weeks=None):
    import exclusive_sofas
    import pandas as pd
    return pd.DataFrame(exclusive_sofas.standard_rows(path, weeks or exclusive_sofas.IN_STOCK_WEEK_THRESHOLD), columns=["Product code", "on hand", "inOutStock", "Next Available Date"])


# brand id -> reader of the supplier's own layout. Not here yet (still by hand): 307 Exclusive Sofas (its rows carry names, not codes: the app matches them to products).
# MANY_FILES: the supplier's converter takes every file of the mail together (Homebrands sends several PDFs that make one list).
BRAND_CONVERTERS = {304: _time_living, 130: _country_living, 219: _homebrands, 315: _beehive, 264: _alexander_rose, 307: _exclusive_sofas}
MANY_FILES = {219}
WEEKS_AWARE = {307}


def _generic(kind: str, path):
    import pandas as pd
    if kind == "xls":
        return pd.read_excel(path, engine="xlrd")
    if kind == "pdf":
        import pdfplumber
        rows = []
        with pdfplumber.open(path) as pdf:
            for page in pdf.pages:
                for table in page.extract_tables():
                    rows.extend(table)
        if len(rows) < 2:
            raise ConvertFailed("No table was found in the PDF.")
        return pd.DataFrame(rows[1:], columns=[str(c or f"col{i}") for i, c in enumerate(rows[0])])
    raise ConvertFailed(f"Nothing to convert for a {kind} file.")


def convert_file(job: dict, workdir: Path):
    """job: { brandId, filename, kind, base64, group: [{ filename, kind, base64 }] }. Returns (new filename, csv bytes) or raises ConvertFailed."""
    import base64
    brand = int(job.get("brandId") or 0)
    files = job.get("group") or [{"filename": job["filename"], "kind": job["kind"], "base64": job["base64"]}]
    paths = []
    for i, f in enumerate(files if brand in MANY_FILES else files[:1]):
        path = Path(workdir) / f"input{i}{Path(f['filename']).suffix or '.' + f['kind']}"
        path.write_bytes(base64.b64decode(f["base64"]))
        paths.append(path)
    path = paths[0]
    try:
        if brand in BRAND_CONVERTERS:
            convert_one = BRAND_CONVERTERS[brand]
            if brand in WEEKS_AWARE:
                df = convert_one(path, int(job.get("inStockWeeks") or 0) or None)  # lists that give lead times: how many weeks count as in stock
            else:
                df = convert_one(paths if brand in MANY_FILES else path)
        elif job.get("special"):
            raise ConvertFailed(f"No converter for brand {brand} yet.")
        else:
            df = _generic(job["kind"], path)
    except ConvertFailed:
        raise
    except Exception as e:  # a processor's own error text is the most useful thing to show
        raise ConvertFailed(str(e)[:240] or e.__class__.__name__)
    return f"{Path(job['filename']).stem}-converted.csv", _csv(df)
