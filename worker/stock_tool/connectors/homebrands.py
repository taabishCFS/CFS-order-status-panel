"""
processors/homebrands.py
--------------------------
Brand 219 — Homebrands.

Unlike Alexander Rose (264) or Exclusive Sofas (307), this brand's data
is completely ORDINARY — a real product code and a real numeric "Free
Stock" quantity, matched the normal way. The only wrinkle is delivery:
instead of one flat file, the supplier sends several separate PDFs
(one per product range — AKA, Bronx, Canterbury Wax, Mini Canterbury
Wax, Province, etc.), each with its own bordered table, and slightly
different column wording ("HB Code" vs "YF Code") and column order.

This extracts (Product code, on hand) from each PDF by finding the
header row containing a "...CODE" column and a "FREE STOCK" column
(header TEXT match, not position — robust to the column-order/wording
differences between the different range PDFs), then combines every
PDF's rows into one supplier dataframe.

Once combined, this uses EXACTLY the standard SUPPLIER_SKU_COL /
SUPPLIER_STOCK_COL column names (utils/file_handler.py) — so the
result plugs straight into the normal match() / build_cfs_import()
pipeline like any other brand's supplier file. No column mapping step
needed at all, since the output is already in the pipeline's own
native column names — same principle as Alexander Rose/Exclusive
Sofas skipping the mapping UI, just for a different reason (here it's
skipped because there's nothing left to map, not because the matching
logic itself is custom).
"""
import pandas as pd

PRODUCT_CODE_COL = "Product code"  # matches SUPPLIER_SKU_COL exactly
ON_HAND_COL = "on hand"            # matches SUPPLIER_STOCK_COL exactly


def extract_code_qty_table(pdf_path) -> pd.DataFrame:
    """
    Extracts (Product code, on hand) from ONE PDF. Returns an empty
    DataFrame (not an error) if no table with both a Code and a Free
    Stock column is found — callers should treat that as "this PDF had
    nothing usable" rather than a hard failure, since Homebrands sends
    several PDFs and one being oddly formatted shouldn't block the rest.
    """
    import pdfplumber

    rows = []
    with pdfplumber.open(pdf_path) as pdf:
        for page in pdf.pages:
            for table in page.extract_tables():
                code_idx = qty_idx = header_row_idx = None
                for i, row in enumerate(table):
                    cells = [str(c).strip().upper() if c else "" for c in row]
                    code_matches = [j for j, c in enumerate(cells) if "CODE" in c]
                    qty_matches = [j for j, c in enumerate(cells) if "FREE STOCK" in c]
                    if code_matches and qty_matches:
                        code_idx, qty_idx, header_row_idx = code_matches[0], qty_matches[0], i
                        break
                if code_idx is None:
                    continue  # this table doesn't have the columns we need — skip it, not an error

                for row in table[header_row_idx + 1:]:
                    if code_idx >= len(row) or qty_idx >= len(row):
                        continue
                    code, qty = row[code_idx], row[qty_idx]
                    if not code or not str(code).strip():
                        continue
                    # Only fix the PDF-wrap artifact (a code split across
                    # two lines within one cell, e.g. "PRV-\nBST03/02W")
                    # — do NOT strip genuine internal spaces, since some
                    # codes in this data are legitimately space-separated
                    # (e.g. "AK KRBF 90") and Froogle's own code format
                    # for this brand isn't known here, so it's safer to
                    # preserve the source's original formatting than to
                    # guess-normalise it.
                    code = str(code).replace("\n", "").strip()
                    qty_str = str(qty).strip() if qty else ""
                    if not qty_str.lstrip("-").isdigit() or not code:
                        continue
                    rows.append({PRODUCT_CODE_COL: code, ON_HAND_COL: int(qty_str)})

    return pd.DataFrame(rows, columns=[PRODUCT_CODE_COL, ON_HAND_COL])


def extract_combined_code_qty(pdf_paths) -> pd.DataFrame:
    """
    Runs extract_code_qty_table() across every given PDF path and
    combines them into one supplier dataframe, ready to feed straight
    into the standard matching pipeline.
    """
    dfs = [extract_code_qty_table(p) for p in pdf_paths]
    if not dfs:
        return pd.DataFrame(columns=[PRODUCT_CODE_COL, ON_HAND_COL])
    return pd.concat(dfs, ignore_index=True)


def process_batch_and_save(pdf_paths, brand_id: int, brand_name: str, output_folder: str) -> str:
    """
    Full "do everything and save" entry point for a batch of Homebrands
    PDFs — combines them, runs the completely standard match() /
    build_cfs_import() pipeline (this brand needs no custom matching
    logic, unlike Alexander Rose/Exclusive Sofas), and saves output
    files exactly like every other brand.

    This is the ONE place both app.py (manual multi-PDF upload) and
    process_email_folder.py (PDFs dropped in the email folder, grouped
    by brand id) call into — single source of truth, not two
    separately-maintained copies of the same pipeline call sequence.

    Returns a summary string, same contract as
    process_email_folder.process_one_file() — raises on failure,
    caller decides what to do with the files.
    """
    from processors.froogle_processor import prepare
    from processors.stock_matcher import match, build_cfs_import
    from processors.stock_logic import detect_match_column
    from processors.variant_processor import prepare_variants, match_variants, build_variant_import
    from utils.api_fetcher import fetch_brand_data
    from utils.file_handler import export_csv
    from utils.excel_exporter import export_xlsx
    from utils.output_saver import save_output_files
    from utils.lead_times import load_lead_times
    from pathlib import Path

    supplier_df = extract_combined_code_qty(pdf_paths)
    if supplier_df.empty:
        raise ValueError(
            f"No usable rows found across {len(pdf_paths)} PDF(s) — none had "
            f"both a recognisable Code column and a Free Stock column."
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
    froogle_bytes               = export_xlsx(updated_froogle)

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

    save_dir, saved_files = save_output_files(brand_name, brand_id, output_folder, results)

    return (
        f"{len(supplier_df)} rows from {len(pdf_paths)} PDF(s), "
        f"{len(cfs_matched)} matched, {len(cfs_unmatched)} unmatched — saved to {save_dir}"
    )
