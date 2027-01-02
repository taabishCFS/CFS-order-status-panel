"""
processors/beehive.py
-----------------------
Brand 315 — Beehive Furniture.

Beehive's live stock feed (connectors/beehive.py) is keyed by the
supplier's own internal "sku" (e.g. "alaya_grey_u_shape") — but the CFS
Froogle API for this brand doesn't know that sku at all; it only knows
a real Product Code (e.g. "ALA-C-GR"). The two don't share any
convention that could be derived automatically (they're not the same
string with a prefix/suffix difference like other brands' quirks —
they're just two unrelated identifiers for the same product), so a
crosswalk is required.

That crosswalk is "Beehive_SKU_Map.xlsx" at the project root (same
"replace any time it changes, no code changes needed" convention as
Brand_ID.xlsx) — built from the supplier's own
"beehive_inventory_master" export, which lists both identifiers side by
side ("Product Code" and "Scraped SKU") for every product. This module
reads that file to translate each live-feed row's sku into the real
Product Code before anything gets matched against Froogle.

Any live-feed sku with no entry in the crosswalk is skipped rather than
guessed at, and returned separately (see extract_stock's second return
value) so the caller can surface it — most likely a brand-new product
Beehive added after the crosswalk was last refreshed, needing a row
added to Beehive_SKU_Map.xlsx.
"""
from pathlib import Path

import pandas as pd

PRODUCT_CODE_COL   = "Product code"       # matches SUPPLIER_SKU_COL exactly
ON_HAND_COL        = "on hand"            # matches SUPPLIER_STOCK_COL exactly
NEXT_AVAILABLE_COL = "Next Available Date"  # matches SUPPLIER_DATE_COL exactly

SKU_MAP_FILE = Path(__file__).resolve().parent.parent / "data" / "Beehive_SKU_Map.xlsx"


def _find_col(header_row, target: str):
    """0-based index of the first header cell whose text exactly matches
    `target` (case-insensitive), or None if not found."""
    for i, cell in enumerate(header_row):
        if cell is not None and str(cell).strip().upper() == target.upper():
            return i
    return None


def load_sku_map(path=None) -> dict:
    """Reads Beehive_SKU_Map.xlsx's "Inventory" sheet and returns a
    {scraped sku: product code} dict. Looks columns up by header NAME
    ("Product Code" / "Scraped SKU"), not position, so re-ordering or
    adding columns to the master file later won't break this."""
    import openpyxl

    map_path = Path(path) if path else SKU_MAP_FILE
    if not map_path.exists():
        raise FileNotFoundError(
            f"Beehive SKU map not found at {map_path}. This must be the "
            f"supplier's 'beehive_inventory_master' export, with 'Product "
            f"Code' and 'Scraped SKU' columns."
        )

    wb = openpyxl.load_workbook(map_path, data_only=True, read_only=True)
    try:
        sheet_name = "Inventory" if "Inventory" in wb.sheetnames else wb.sheetnames[0]
        ws = wb[sheet_name]
        rows = ws.iter_rows(values_only=True)
        header = next(rows, None)
        if header is None:
            return {}

        code_idx = _find_col(header, "Product Code")
        sku_idx  = _find_col(header, "Scraped SKU")
        if code_idx is None or sku_idx is None:
            raise ValueError(
                "Beehive_SKU_Map.xlsx is missing a 'Product Code' or "
                "'Scraped SKU' column — check the sheet hasn't been "
                "restructured."
            )

        sku_to_code = {}
        for row in rows:
            if sku_idx >= len(row) or code_idx >= len(row):
                continue
            sku, code = row[sku_idx], row[code_idx]
            if sku is None or code is None:
                continue
            sku_str, code_str = str(sku).strip(), str(code).strip()
            if sku_str and code_str:
                sku_to_code[sku_str] = code_str
        return sku_to_code
    finally:
        wb.close()


def _load_feed(path) -> pd.DataFrame:
    path_str = str(path).lower()
    if path_str.endswith((".xlsx", ".xls")):
        engine = "xlrd" if path_str.endswith(".xls") else "openpyxl"
        return pd.read_excel(path, dtype=str, engine=engine, keep_default_na=False)
    try:
        return pd.read_csv(path, dtype=str, keep_default_na=False, encoding="utf-8")
    except UnicodeDecodeError:
        return pd.read_csv(path, dtype=str, keep_default_na=False, encoding="latin-1")


def extract_stock(feed_path, sku_map: dict = None) -> tuple:
    """Reads the live Beehive stock feed and translates each row's
    supplier sku into the real Froogle Product Code via the crosswalk.

    Returns (supplier_df, unmapped_skus) — unmapped_skus is the list of
    live-feed skus that had no entry in the crosswalk (skipped, not
    guessed at)."""
    if sku_map is None:
        sku_map = load_sku_map()

    feed_df = _load_feed(feed_path)
    feed_df.columns = [str(c).strip() for c in feed_df.columns]

    out_rows = []
    unmapped = []
    for _, row in feed_df.iterrows():
        sku = str(row.get("sku", "")).strip()
        if not sku:
            continue
        code = sku_map.get(sku)
        if not code:
            unmapped.append(sku)
            continue

        qty_raw = str(row.get("stock_level", "")).strip()
        try:
            qty = int(float(qty_raw)) if qty_raw else 0
        except ValueError:
            qty = 0

        note = str(row.get("next_restock_date", "")).strip()

        out_rows.append({
            PRODUCT_CODE_COL: code,
            ON_HAND_COL: qty,
            NEXT_AVAILABLE_COL: note,
        })

    supplier_df = pd.DataFrame(out_rows, columns=[PRODUCT_CODE_COL, ON_HAND_COL, NEXT_AVAILABLE_COL])
    return supplier_df, sorted(set(unmapped))


def process_and_save(feed_path, brand_id: int, brand_name: str, output_folder: str, source: str = "manual") -> str:
    """
    Full "do everything and save" entry point — translates sku -> Product
    Code via the crosswalk, then runs the completely standard
    match()/build_cfs_import() pipeline (same as Time Living/Country
    Living), and saves output files exactly like every other brand.

    This is the ONE place both app.py (auto-fetch + manual upload) and
    process_email_folder.py (file dropped in the email folder) call
    into — single source of truth, not two separately-maintained copies.

    source: passed straight through to save_output_files() for the daily
    run log — "manual" (app.py) or "email" (process_email_folder.py),
    whichever actually called this.

    Returns a summary string, same contract as
    process_email_folder.process_one_file() — raises on failure, caller
    decides what to do with the file.
    """
    import time
    from processors.froogle_processor import prepare
    from processors.stock_matcher import match, build_cfs_import
    from processors.stock_logic import detect_match_column
    from processors.variant_processor import prepare_variants, match_variants, build_variant_import
    from utils.api_fetcher import fetch_brand_data
    from utils.file_handler import export_csv
    from utils.excel_exporter import export_xlsx
    from utils.output_saver import save_output_files
    from utils.lead_times import load_lead_times

    started_at = time.monotonic()

    supplier_df, unmapped_skus = extract_stock(feed_path)
    if supplier_df.empty:
        raise ValueError(
            "No usable rows found — none of the feed's sku values had a "
            "matching entry in Beehive_SKU_Map.xlsx."
        )

    lead_times_file = Path(__file__).resolve().parent.parent / "Brand_ID.xlsx"
    brand_lead_time = load_lead_times(lead_times_file).get(brand_id, "")

    products_df, variants_df = fetch_brand_data(brand_id)
    has_variants = len(variants_df) > 0

    froogle_prepared           = prepare(products_df)
    match_col                  = detect_match_column(froogle_prepared, supplier_df)
    updated_froogle            = match(froogle_prepared, supplier_df, match_col)
    cfs_matched, cfs_unmatched = build_cfs_import(froogle_prepared, supplier_df, match_col, delivery_time=brand_lead_time)
    cfs_import_bytes           = export_csv(pd.concat([cfs_matched, cfs_unmatched], ignore_index=True))
    froogle_bytes              = export_xlsx(updated_froogle)

    results = {
        "cfs_import_bytes": cfs_import_bytes,
        "froogle_bytes":    froogle_bytes,
        "has_variants":     has_variants,
    }

    if has_variants:
        variant_prepared           = prepare_variants(variants_df)
        updated_variants           = match_variants(variant_prepared, supplier_df)
        var_matched, var_unmatched = build_variant_import(variant_prepared, supplier_df, froogle_prepared, delivery_time=brand_lead_time)
        cfs_variant_bytes          = export_csv(pd.concat([var_matched, var_unmatched], ignore_index=True))
        variant_bytes              = export_xlsx(updated_variants)
        results.update({
            "cfs_variant_bytes": cfs_variant_bytes,
            "variant_bytes":     variant_bytes,
        })

    save_dir, saved_files = save_output_files(
        brand_name, brand_id, output_folder, results, started_at=started_at, source=source
    )

    summary = (
        f"{len(supplier_df)} sku(s) translated via crosswalk, "
        f"{len(cfs_matched)} matched, {len(cfs_unmatched)} unmatched"
    )
    if unmapped_skus:
        summary += f", {len(unmapped_skus)} sku(s) had no crosswalk entry (skipped)"
    summary += f" — saved to {save_dir}"
    return summary
