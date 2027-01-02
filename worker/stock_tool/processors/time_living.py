"""
processors/time_living.py
--------------------------
Brand 304 — Time Living.

Time Living's own stock file is NOT a normal one-row-per-product table —
it's a "wide" layout: one row per model+colour, with up to 5 bed/mattress
sizes (3ft, 4ft, 4ft6, 5ft, 6ft) each having its own quantity AND its own
product code, in FIXED column positions (0-indexed):

    col 4  -> 3ft   quantity        col 12 -> 3ft   product code
    col 5  -> 4ft   quantity        col 13 -> 4ft   product code
    col 6  -> 4ft6  quantity        col 14 -> 4ft6  product code
    col 7  -> 5ft   quantity        col 15 -> 5ft   product code
    col 8  -> 6ft   quantity        col 16 -> 6ft   product code

i.e. a size's product code column is always exactly its quantity
column + 8 — verified against every single product row in the real file
(fabric bed frames, metal bed frames, wooden frames, bedside tables,
mattresses) with zero exceptions.

Column 9 sometimes carries a free-text note ("Docking End August 2026",
"Docking Mid August 2026", etc.) — carried straight through as the Next
Available Date, unmodified, for every code produced by that row.

Two genuine edge cases show up throughout the file and are both treated
as "nothing to update" rather than guessed at:
  - a code with no quantity in its column (the size exists as a product
    but no current stock count was given for it)
  - a quantity with no code in its column (nothing to match it against)

Section header rows ("Fabric Bed Frames", "Metal Bed frames", "Wooden
Frames", "Bedside Tables", "Mattress - Stocklist") and the trailing "KEY"
legend block have neither a code nor a quantity in any size column, so
they fall out naturally from the same two rules above — no hardcoded
label text needed.

Negative quantities appear in the source file (e.g. an oversold size)
and are passed through unmodified — clamping to 0 is already handled
downstream by stock_logic.resolve_stock(), same as every other brand.

The file can arrive either as the supplier's original .xls/.xlsx (manual
upload) or as the auto-fetch connector's own CSV (connectors/time_living.py
+ connectors/base.py always normalises fetched files to CSV) — both are
read as a raw, headerless grid so column POSITIONS line up with the
fixed offsets above regardless of which format it came in as.
"""
import pandas as pd

PRODUCT_CODE_COL   = "Product code"       # matches SUPPLIER_SKU_COL exactly
ON_HAND_COL        = "on hand"            # matches SUPPLIER_STOCK_COL exactly
NEXT_AVAILABLE_COL = "Next Available Date"  # matches SUPPLIER_DATE_COL exactly

_QTY_COLS    = [4, 5, 6, 7, 8]
_CODE_OFFSET = 8   # code column = qty column + 8
_NOTE_COL    = 9


def _load_raw_grid(path) -> pd.DataFrame:
    """Load the file as a raw, headerless grid — keeps column POSITIONS
    lined up with the fixed offsets above no matter which format this
    came in as (manual .xls/.xlsx upload, or the auto-fetch connector's
    own CSV)."""
    path_str = str(path).lower()
    if path_str.endswith(".csv"):
        return pd.read_csv(path, header=None, dtype=str, keep_default_na=False)
    engine = "xlrd" if path_str.endswith(".xls") else "openpyxl"
    return pd.read_excel(path, header=None, dtype=str, engine=engine, keep_default_na=False)


def extract_stock(path) -> pd.DataFrame:
    """Reshape Time Living's wide stock list into standard
    (Product code, on hand, Next Available Date) rows — one row per
    size/code actually present with a matching quantity."""
    df = _load_raw_grid(path)
    ncols = df.shape[1]
    out_rows = []

    for _, row in df.iterrows():
        note = str(row[_NOTE_COL]).strip() if _NOTE_COL < ncols else ""

        for qty_col in _QTY_COLS:
            code_col = qty_col + _CODE_OFFSET
            if qty_col >= ncols or code_col >= ncols:
                continue

            code    = str(row[code_col]).strip()
            qty_raw = str(row[qty_col]).strip()

            if not code or not qty_raw:
                continue  # code without qty, or qty without code — skip, don't guess

            try:
                qty = int(float(qty_raw))
            except ValueError:
                continue  # not actually numeric (stray text) — skip

            out_rows.append({
                PRODUCT_CODE_COL: code,
                ON_HAND_COL: qty,
                NEXT_AVAILABLE_COL: note,
            })

    return pd.DataFrame(out_rows, columns=[PRODUCT_CODE_COL, ON_HAND_COL, NEXT_AVAILABLE_COL])


def process_and_save(path, brand_id: int, brand_name: str, output_folder: str, source: str = "manual") -> str:
    """
    Full "do everything and save" entry point — reshapes the wide stock
    list, runs the completely standard match() / build_cfs_import()
    pipeline (this brand needs no custom matching logic, same as
    Homebrands/Country Living), and saves output files exactly like
    every other brand.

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
    import pandas as pd
    from pathlib import Path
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

    supplier_df = extract_stock(path)
    if supplier_df.empty:
        raise ValueError(
            "No usable rows found — no row had both a product code and a "
            "matching quantity in any of the 3ft/4ft/4ft6/5ft/6ft columns."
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

    return (
        f"{len(supplier_df)} code row(s) extracted, "
        f"{len(cfs_matched)} matched, {len(cfs_unmatched)} unmatched — saved to {save_dir}"
    )
