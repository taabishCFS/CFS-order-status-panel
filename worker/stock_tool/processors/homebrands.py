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

Some range PDFs (confirmed on Canterbury Wax / Mini Canterbury Wax) also
carry extra "Shipped"/"Confirmed" columns for stock already on order,
each headed with its own ETA text next to the main table, e.g. "26.1 PT3
ETA END SEPT" (or "...ETA TBC" when no date has been confirmed yet). When
a row has a quantity under one of these columns, that column's own ETA is
used as the row's restock date — same "Next Available Date" field every
other brand uses, so it flows into the CFS import the normal way for any
row that resolves OUT OF STOCK. Most Homebrands range PDFs don't have
these columns at all, and rows/PDFs without one simply get no date, same
as before this was added.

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
import re
from datetime import datetime

import pandas as pd

from utils.date_normaliser import normalise_date

PRODUCT_CODE_COL = "Product code"      # matches SUPPLIER_SKU_COL exactly
ON_HAND_COL = "on hand"                # matches SUPPLIER_STOCK_COL exactly
NEXT_AVAILABLE_COL = "Next Available Date"  # matches SUPPLIER_DATE_COL exactly —
# blank on most of these PDFs (no restock-date info at all), but SOME range
# PDFs (confirmed on Canterbury Wax / Mini Canterbury Wax) add extra
# "Shipped"/"Confirmed" columns alongside the standard Code/Free Stock
# ones, each headed with its own ETA text, e.g. "26.1 PT3 ETA END SEPT" —
# populated from those when present (see _find_delivery_columns /
# _delivery_date_for_row below). supplier_slim() in stock_logic.py hard-
# requires this column to exist regardless, so it has to be present even
# if every value is empty.

# Marks a column as a delivery/ETA column, e.g. "26.1 PT3 ETA END SEPT" or
# "26.1 PT2 ETA TBC" — confirmed on Canterbury Wax / Mini Canterbury Wax,
# where "Shipped"/"Confirmed" sit as a merged header row above these (the
# merged text itself lands in its own separate table row, never in the
# same row as "Code"/"Free Stock", so it's not usable as the marker —
# every one of these per-shipment columns spells out "ETA" in its own
# header cell instead, which is used here directly).
_ETA_MARKER = "ETA"


def _find_delivery_columns(header_cells) -> list:
    """
    Column indices (paired with the real date parsed from that column's
    OWN header text) for every ETA/delivery column in this table's header
    row. A column like "...ETA TBC" is still found here, but its parsed
    date is None — date_normaliser.normalise_date() only recognises an
    actual date or an "end of <month>"-style phrase ("END SEPT" resolves
    to the last day of September), not "TBC" (to be confirmed), so a
    row's value under that column is correctly never treated as having a
    real restock date until the supplier actually gives one.
    """
    cols = []
    for j, cell in enumerate(header_cells):
        text = str(cell or "").strip().upper()
        if _ETA_MARKER in text:
            parsed = normalise_date(text) or None
            cols.append((j, parsed))
    return cols


def _delivery_date_for_row(row, delivery_columns) -> str:
    """
    Earliest delivery-column date that both (a) has a value in this row —
    i.e. a shipment is actually confirmed against it — and (b) has a
    header that resolved to a real date (an "ETA TBC" column never
    qualifies, exactly like a blank cell). Returns "" if neither
    condition is met by any delivery column, or there are none at all.
    """
    candidates = []
    for col_idx, header_date in delivery_columns:
        if not header_date:
            continue
        if col_idx >= len(row):
            continue
        cell = row[col_idx]
        if cell is not None and str(cell).strip():
            candidates.append(header_date)
    if not candidates:
        return ""
    return min(candidates, key=lambda d: datetime.strptime(d, "%d-%m-%Y"))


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
            page_had_table = False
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
                page_had_table = True

                delivery_columns = _find_delivery_columns(table[header_row_idx])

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
                    next_available = _delivery_date_for_row(row, delivery_columns)
                    rows.append({PRODUCT_CODE_COL: code, ON_HAND_COL: int(qty_str), NEXT_AVAILABLE_COL: next_available})

            if page_had_table:
                rows.extend(_recover_borderless_rows(page, rows))

    return pd.DataFrame(rows, columns=[PRODUCT_CODE_COL, ON_HAND_COL, NEXT_AVAILABLE_COL])


# pdfplumber's table extraction relies on the PDF's own drawn cell borders
# to know where a row starts/ends. Confirmed (via AKA.pdf, product
# "AK-DIST-150") that when a product row happens to be the LAST row on a
# page and its bottom border wasn't drawn in the source PDF, extract_tables()
# silently drops that row entirely rather than including it — a genuine
# data-loss bug in the underlying library's row detection, not a code-format
# issue: page.rects showed ruled horizontal lines every ~28.5pt down the
# page, stopping one row short of the actual last product row, with no
# closing line between it and the page edge.
#
# Checked all 5 Homebrands range PDFs directly against their raw extracted
# text: this only ever affects a row sitting in that exact position (below
# the LAST ruled horizontal line on a page). Recovery is deliberately
# scoped to just that narrow strip of the page — an earlier version of
# this that pattern-matched the page's full text also caught wrapped
# description words that happen to look like "LETTERS SPACE WORD SPACE
# NUMBER" (e.g. "BAR TABLE 120" inside a Bronx description) as false
# product rows. Restricting the scan to the geometry where the real bug
# occurs avoids that.
_ROW_CODE_RE = re.compile(r"\b([A-Z]{1,3}[- ][A-Z0-9]{2,8}[- ][0-9]{2,4})\b")
_TRAILING_NUMS_RE = re.compile(r"(-?\d+)\s+(-?\d+)\s*$")


def _recover_borderless_rows(page, already_found_rows) -> list:
    """
    Fallback pass: look ONLY below this page's lowest ruled horizontal
    line (rects with near-zero height — how the table's own row borders
    show up) for a product line extract_tables() couldn't have closed
    off, and therefore silently dropped. If the text down there contains
    a currency symbol, a code-shaped token, and trailing number columns
    that aren't already captured, pull the code and the "Free Stock"
    quantity (confirmed as the second-to-last number on the line, both
    from this file's own header order "...Free Stock, TOTAL Back" and by
    cross-checking an already-correctly-extracted row like "AK KRDT 300"
    -> qty 2) straight out of that text.
    """
    horizontal_lines = [r["top"] for r in page.rects if r["bottom"] - r["top"] < 1]
    if not horizontal_lines:
        return []  # no ruled table grid on this page at all — nothing to recover against
    last_line_y = max(horizontal_lines)

    orphan_words = [w for w in page.extract_words() if w["top"] > last_line_y + 1]
    if not orphan_words:
        return []
    orphan_words.sort(key=lambda w: w["x0"])
    line = " ".join(w["text"] for w in orphan_words)

    if "£" not in line:
        return []

    code_match = _ROW_CODE_RE.search(line.upper())
    if not code_match:
        return []
    code = code_match.group(1).strip()
    code_norm = code.replace("-", " ")

    already_codes = [
        str(r[PRODUCT_CODE_COL]).strip().upper().replace("-", " ")
        for r in already_found_rows
    ]
    if any(code_norm in existing or existing in code_norm for existing in already_codes):
        return []  # already captured normally

    nums_match = _TRAILING_NUMS_RE.search(line)
    if not nums_match:
        return []
    qty_str = nums_match.group(1)
    if not qty_str.lstrip("-").isdigit():
        return []

    return [{PRODUCT_CODE_COL: code, ON_HAND_COL: int(qty_str), NEXT_AVAILABLE_COL: ""}]



# Known one-off typos in the supplier's own PDFs — genuine data-entry
# mistakes in their document, not a formatting convention (that's what
# stock_logic.normalize_code()'s hyphen/whitespace stripping already
# handles). Confirmed by checking the raw PDF text directly: every other
# Canterbury Wax code reads "CTBR WAX##", but this one row alone reads
# "CTRR WAX95" (B mistyped as R) — Froogle's own code for the matching
# product is "CTBR WAX95", so without this correction that one row would
# never match no matter how codes are normalised.
# Add more entries here if further one-off supplier typos turn up —
# each entry is the literal (uppercased) code as it appears in the PDF.
KNOWN_CODE_TYPOS = {
    "CTRR WAX95": "CTBR WAX95",
}


def _fix_known_typos(code: str) -> str:
    return KNOWN_CODE_TYPOS.get(str(code).strip().upper(), code)


# A chunk of the AKA range's rows carry a stray trailing 1-2 letter token
# after the size number — e.g. "AK BODT 150 N", "AK BUBF 90 ND",
# "AK KRBF 90 WD", "AK ALBF 170 D" — that Froogle's own code for the
# exact same product never has (Froogle: "AK-BODT-150", "AK-BUBF-90",
# "AK-KRBF-90", "AK-ALBF-170" — no suffix at all). Confirmed against 16
# separate AKA rows, all following the identical shape, so this reads as
# a genuine PDF export artifact (most likely a merged-in finish/colour
# column) rather than a meaningful part of the product code — stripping
# it is what makes these rows matchable at all.
_AKA_TRAILING_SUFFIX = re.compile(r"^(AK\s+[A-Z0-9]+\s+\d+)\s+[A-Z]{1,2}$")


def _strip_aka_trailing_suffix(code: str) -> str:
    m = _AKA_TRAILING_SUFFIX.match(str(code).strip())
    return m.group(1) if m else code


def extract_combined_code_qty(pdf_paths) -> pd.DataFrame:
    """
    Runs extract_code_qty_table() across every given PDF path, combines
    them into one supplier dataframe, and corrects any known one-off
    supplier typos (see KNOWN_CODE_TYPOS) — ready to feed straight into
    the standard matching pipeline.
    """
    dfs = [extract_code_qty_table(p) for p in pdf_paths]
    if not dfs:
        return pd.DataFrame(columns=[PRODUCT_CODE_COL, ON_HAND_COL, NEXT_AVAILABLE_COL])
    combined = pd.concat(dfs, ignore_index=True)
    combined[PRODUCT_CODE_COL] = combined[PRODUCT_CODE_COL].apply(_fix_known_typos)
    combined[PRODUCT_CODE_COL] = combined[PRODUCT_CODE_COL].apply(_strip_aka_trailing_suffix)
    return combined


def process_batch_and_save(pdf_paths, brand_id: int, brand_name: str, output_folder: str, source: str = "manual") -> str:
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

    source: passed straight through to save_output_files() for the daily
    run log — "manual" (app.py) or "email" (process_email_folder.py),
    whichever actually called this.

    Returns a summary string, same contract as
    process_email_folder.process_one_file() — raises on failure,
    caller decides what to do with the files.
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
    from pathlib import Path

    started_at = time.monotonic()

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

    save_dir, saved_files = save_output_files(
        brand_name, brand_id, output_folder, results, started_at=started_at, source=source
    )

    return (
        f"{len(supplier_df)} rows from {len(pdf_paths)} PDF(s), "
        f"{len(cfs_matched)} matched, {len(cfs_unmatched)} unmatched — saved to {save_dir}"
    )
