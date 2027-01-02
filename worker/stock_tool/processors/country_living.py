"""
processors/country.py
-----------------------
Brand 130 — Country Living.

Ordinary code+quantity matching (like Homebrands, 219) — a real supplier
product code and a real numeric "Free" stock quantity — but delivered as
ONE xlsx workbook with a separate SHEET per product range (AVON, CHAIRS,
DORSET, DORSET RUSTIC, DORSET IVORY, LYDFORD PAINTED, LYDFORD OAK,
MORETON, NEW OAK, SOMERSET, ARRAY, BERGEN, BURFORD, CHILTERN, HENLEY,
LUNDY, NEVADA, VERMONT, WILTSHIRE PAINTED — 19 sheets in the file this
was built against), rather than one flat table or several separate
files. Every sheet gets merged into one supplier dataframe.

Each sheet's own header row (row 1 in every sheet seen) reads
"Code | Cube | Description | Free | ..." optionally followed by several
"W/Com" columns (future incoming-stock commitments by date). Matching
itself only uses Code and Free, same as before — but for a row's "Next
Available Date" (used downstream for any row that resolves OUT OF STOCK),
the EARLIEST W/Com column that has any value in that row is used, whatever
its quantity (confirmed with the user: the committed quantity doesn't
matter, only the date). See _find_commit_columns / _next_commit_date
below. Sheets with no W/Com columns at all (e.g. AVON, ARRAY, HENLEY)
simply get no restock date, same as before this change.

Below the header, every sheet mixes real product rows in with several
kinds of non-data row: blank spacer rows, a repeated "ETA W/C" / "Stock"
sub-header, a "DISCONTINUED" label (present as static boilerplate near
the top of several sheets — never actually followed by anything that
reads as discontinued in this file, so treated as noise like every other
label), and finish/sub-collection name labels (e.g. "ELLIPSE", "IVORY",
"GREY MIST", "CLEAR GLASS TOP"). None of these carry both a real Code
AND a numeric Free value at once, so filtering on "has a Code AND Free
parses as a number" cleanly keeps only genuine product rows without
needing to special-case any of them individually.

Negative Free values do appear in the source file (e.g. an oversold
range) — passed through as-is; clamping to 0 is already handled
downstream by stock_logic.resolve_stock(), same as every other brand.

Once combined, this uses EXACTLY the standard SUPPLIER_SKU_COL /
SUPPLIER_STOCK_COL column names (utils/file_handler.py) — so the result
plugs straight into the normal match() / build_cfs_import() pipeline
like any other brand's supplier file, same principle as Homebrands. No
column mapping step needed at all.
"""
import re
from datetime import date, datetime
import pandas as pd

from utils.date_normaliser import MONTHS, _guess_year

PRODUCT_CODE_COL = "Product code"      # matches SUPPLIER_SKU_COL exactly
ON_HAND_COL = "on hand"                # matches SUPPLIER_STOCK_COL exactly
NEXT_AVAILABLE_COL = "Next Available Date"  # matches SUPPLIER_DATE_COL exactly —
# populated from this sheet's own "W/Com" incoming-shipment columns when a
# product has one due (see _find_commit_columns / _next_commit_date below).
# Left blank when a sheet has no W/Com columns at all, or none are
# populated for a given row — supplier_slim() in stock_logic.py hard-
# requires this column to exist regardless, so it has to be present even
# if every value is empty.

# The header row that carries each "W/Com" column's actual date. Every
# sheet seen puts it directly below the "Code | Cube | Description | Free"
# header row (row 1, 0-based) — confirmed across all 19 sheets in the
# workbook this was built against.
_DATE_ROW_INDEX = 1

# Most W/Com columns carry a real Excel date in that row, but the very
# first commit column in several sheets (CHAIRS, DORSET, DORSET IVORY,
# LYDFORD OAK) is instead plain text with no year, e.g. "28th Sept",
# "14th Sept", "7th Sept" — resolved the same way any other bare
# month/day reference in this tool is: guess the year from today's date,
# reusing MONTHS/_guess_year straight from date_normaliser.py (the same
# private helper stock_logic.py already reuses for exactly this reason).
_TEXT_HEADER_DATE_RE = re.compile(r"(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)")


def _parse_commit_header(value):
    """Turn one W/Com column's header cell into a real `date`, or None if
    it isn't parseable. Handles both a real Excel date (openpyxl gives us
    a datetime) and the plain-text "28th Sept" style header some sheets
    use for their first commit column."""
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    if value is None:
        return None

    text = str(value).strip()
    if not text:
        return None

    m = _TEXT_HEADER_DATE_RE.match(text)
    if not m:
        return None
    day = int(m.group(1))
    month_key = m.group(2).strip().lower()
    month_num = MONTHS.get(month_key)
    if not month_num:
        return None
    try:
        return date(_guess_year(month_num), month_num, day)
    except ValueError:
        return None


def _find_commit_columns(header_row, date_row) -> list:
    """
    Column indices (paired with their real, parsed date) for every
    "W/Com" column in this sheet, sorted earliest-first. Sorted by the
    parsed date rather than assumed from column order — every sheet seen
    already lists them chronologically left to right, but sorting
    explicitly means a reordered column wouldn't silently give the wrong
    answer.
    """
    if date_row is None:
        return []
    cols = []
    for i, cell in enumerate(header_row):
        if cell is not None and str(cell).strip().upper() == "W/COM":
            parsed = _parse_commit_header(date_row[i] if i < len(date_row) else None)
            if parsed is not None:
                cols.append((i, parsed))
    cols.sort(key=lambda c: c[1])
    return cols


def _next_commit_date(row, commit_columns) -> str:
    """
    Earliest W/Com column that has ANY value in this row — confirmed with
    the user that the quantity itself doesn't matter here, only whether a
    shipment is committed against that date at all. Returns "" (leave
    blank, don't guess) if this row has nothing in any commit column.
    """
    for col_idx, commit_date in commit_columns:  # already sorted earliest-first
        if col_idx >= len(row):
            continue
        value = row[col_idx]
        if value is not None and str(value).strip() != "":
            return commit_date.strftime("%Y-%m-%d")
    return ""

# Label rows that are pure boilerplate, never a real finish/sub-collection
# name — confirmed by checking what actually follows them in this file:
# "DISCONTINUED" sits right after the header on several sheets (BURFORD,
# CHILTERN, HENLEY, LUNDY, NEVADA, VERMONT, ARRAY, BERGEN, WILTSHIRE
# PAINTED) but is never actually followed by anything that reads as
# discontinued — it's just static template text. "ETA W/C" is the
# repeated sub-header, and the Dorset Rustic footer note is exactly that,
# a footer note.
_NOISE_LABELS = {"DISCONTINUED", "ETA W/C", "STOCK", "FOR CHAIRS SEE 'CHAIR' TAB"}

# Some sheets split one product range across several named finish
# sections (e.g. LYDFORD PAINTED: "GREY MIST" then "WHITE"; DORSET IVORY:
# "IVORY" then "WHITE" then "MOON GREY"; WILTSHIRE PAINTED: "MOON GREY"
# only). Confirmed directly against Froogle's own codes for these three
# sheets: Froogle's code is the bare supplier code PLUS a single finish
# letter tacked on the end (e.g. supplier "LYD094" -> Froogle "LYD094G",
# supplier "DPT003" -> Froogle "DPT003I", supplier "WPT031" -> Froogle
# "WPT031M") — a completely different convention to every other sheet in
# this workbook, which all match Froogle's code literally as-is.
#
# This dict is intentionally NOT a generic "first letter of any label"
# rule — sheets like ARRAY ("ELLIPSE"/"NOOK") and NEVADA/VERMONT ("CLEAR
# GLASS TOP" etc.) already bake their own finish letter directly into
# the supplier code (e.g. "ELI002G", "NEV147C") and match Froogle
# literally too, so blindly suffixing every labelled section would have
# corrupted those. Scoped to only the 3 labels actually confirmed to
# need it.
_BARE_FINISH_ALIASES = {"GREY MIST": "G", "IVORY": "I", "MOON GREY": "M"}

# The second (non-default) finish within a "P<letter>"-suffixed sub-group
# (e.g. "LYD001PW" for White, "DPT003PM" for Moon Grey) — confirmed
# Froogle's own code for these is the same but with the leading "P"
# dropped ("LYD001W", "DPT003M"). Narrow, structural pattern (a literal
# trailing "P" + single letter), so this can't accidentally fire on an
# unrelated code — nothing else in the workbook ends this way (e.g.
# ARRAY's "ELI005P" ends in a bare "P" with nothing after it, so it
# doesn't match "P<letter>$" at all).
_P_SUFFIX_RE = re.compile(r"^(.+)P([A-Z])$")

# Strips trailing parenthetical notes some codes carry in the raw file,
# e.g. "DPT031 (NS)" -> "DPT031" (confirmed on Dorset Ivory's wardrobe
# rows) — without this, those rows would never match Froogle at all,
# since the "(NS)" text isn't part of the real product code.
_TRAILING_NOTE_RE = re.compile(r"\s*\([^)]*\)\s*$")

# HENLEY is its own one-off: every code in that sheet carries a trailing
# "N" (HEN054N, HEN064N, HEN072N, HEN094N, HEN134N) that Froogle's own
# code doesn't have at all (Froogle: HEN064, HEN072, HEN094, HEN134) —
# confirmed these were showing up unmatched despite the product clearly
# being in stock. Unlike the finish-letter sheets above, HENLEY has only
# ONE finish and no section label to key off, so this is keyed directly
# by sheet name instead. Scoped to this one sheet/letter pair only —
# stripping a trailing letter generically would have wrongly mangled
# codes elsewhere that legitimately end in a letter, e.g. Chairs'
# "DOR098F" (fabric seat) or Array's "ELI005P" (Pale wood), both of
# which are already correct as extracted and must NOT be touched.
_TRAILING_LETTER_ALIAS_SHEETS = {"HENLEY": "N"}


def _find_col(header_row, target: str):
    """0-based index of the first header cell whose text exactly matches
    `target` (case-insensitive), or None if not found in this row."""
    for i, cell in enumerate(header_row):
        if cell is not None and str(cell).strip().upper() == target:
            return i
    return None


def _clean_code(raw_code) -> str:
    text = str(raw_code).strip()
    return _TRAILING_NOTE_RE.sub("", text).strip()


def extract_sheet(rows: list, sheet_name: str) -> pd.DataFrame:
    """
    Extracts (Product code, on hand) from ONE worksheet's rows (already
    read into plain tuples — see _read_xlsx_sheets/_read_xls_sheets, which
    normalise both supported file formats into this same shape before
    this function ever sees them). Returns an empty DataFrame (not an
    error) if this sheet has no Code+Free header pair at all — callers
    should treat that as "this sheet had nothing usable" rather than a
    hard failure, same convention as Homebrands' per-PDF handling.

    Alongside each real product row, this also emits a second, ALIAS row
    where the finish-suffix convention differs from Froogle's own code
    (see _BARE_FINISH_ALIASES / _P_SUFFIX_RE above) — purely additive,
    never replacing the original extracted code, so any product that
    already matches Froogle literally (the vast majority of this file)
    is completely unaffected.
    """
    rows = list(rows)
    if not rows:
        return pd.DataFrame(columns=[PRODUCT_CODE_COL, ON_HAND_COL, NEXT_AVAILABLE_COL])

    header = rows[0]
    code_idx = _find_col(header, "CODE")
    free_idx = _find_col(header, "FREE")
    desc_idx = _find_col(header, "DESCRIPTION")
    if code_idx is None or free_idx is None:
        return pd.DataFrame(columns=[PRODUCT_CODE_COL, ON_HAND_COL, NEXT_AVAILABLE_COL])

    date_row = rows[_DATE_ROW_INDEX] if len(rows) > _DATE_ROW_INDEX else None
    commit_columns = _find_commit_columns(header, date_row)

    out_rows = []
    current_label = None
    for row in rows[1:]:
        if code_idx >= len(row) or free_idx >= len(row):
            continue
        code, qty = row[code_idx], row[free_idx]

        if (code is None or not str(code).strip()) and not isinstance(qty, (int, float)):
            # Not a product row — check whether it's a finish/sub-section
            # label worth tracking (e.g. "GREY MIST", "WHITE"), as opposed
            # to a blank spacer or known boilerplate text.
            if desc_idx is not None and desc_idx < len(row) and row[desc_idx]:
                label_text = str(row[desc_idx]).strip().upper()
                if label_text and label_text not in _NOISE_LABELS:
                    current_label = label_text
            continue

        if code is None or not str(code).strip():
            continue
        # This is the one check doing all the work of skipping every kind
        # of non-data row (blank spacers, "ETA W/C"/"Stock" sub-header,
        # "DISCONTINUED"/finish-name labels) — none of them have BOTH a
        # real code and a numeric Free value, only genuine product rows do.
        if not isinstance(qty, (int, float)):
            continue

        clean = _clean_code(code)
        qty_int = int(qty)
        next_available = _next_commit_date(row, commit_columns)
        out_rows.append({PRODUCT_CODE_COL: clean, ON_HAND_COL: qty_int, NEXT_AVAILABLE_COL: next_available})

        p_match = _P_SUFFIX_RE.match(clean)
        strip_letter = _TRAILING_LETTER_ALIAS_SHEETS.get(sheet_name)
        if p_match:
            alias = p_match.group(1) + p_match.group(2)
            out_rows.append({PRODUCT_CODE_COL: alias, ON_HAND_COL: qty_int, NEXT_AVAILABLE_COL: next_available})
        elif current_label in _BARE_FINISH_ALIASES:
            alias = clean + _BARE_FINISH_ALIASES[current_label]
            out_rows.append({PRODUCT_CODE_COL: alias, ON_HAND_COL: qty_int, NEXT_AVAILABLE_COL: next_available})
        elif strip_letter and clean.endswith(strip_letter):
            alias = clean[: -len(strip_letter)]
            out_rows.append({PRODUCT_CODE_COL: alias, ON_HAND_COL: qty_int, NEXT_AVAILABLE_COL: next_available})

    return pd.DataFrame(out_rows, columns=[PRODUCT_CODE_COL, ON_HAND_COL, NEXT_AVAILABLE_COL])


# The old binary OLE2/CFBF format every real .xls file starts with — a
# fixed magic number, present regardless of what the file happens to be
# NAMED. Confirmed necessary: Country Living's own file is genuinely this
# old format even when it arrives named "...xlsx" (or the upload widget
# is only handed a ".xlsx" filter) — openpyxl can't open it at all and
# raises immediately, so this can't be handled by just trying openpyxl
# first and falling back. Sniffing the file's own bytes rather than
# trusting its name/extension is exactly what makes this robust to a
# mislabelled file, which is the actual failure mode this exists for.
_XLS_SIGNATURE = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"


def _is_legacy_xls(path) -> bool:
    with open(path, "rb") as f:
        signature = f.read(len(_XLS_SIGNATURE))
    return signature == _XLS_SIGNATURE


def _read_xlsx_sheets(path) -> list:
    """Returns [(sheet_name, rows), ...] for a modern .xlsx/.xlsm file."""
    import openpyxl

    wb = openpyxl.load_workbook(path, data_only=True)
    try:
        return [(name, list(wb[name].iter_rows(values_only=True))) for name in wb.sheetnames]
    finally:
        # Explicitly release the file handle. Windows (unlike Linux) locks
        # a file for as long as anything still holds it open, so leaving
        # this to garbage collection caused the caller's later
        # tmp_path.unlink() to fail with "process cannot access the file"
        # — this is what was hit in practice, just from a never-closed
        # pd.ExcelFile() call elsewhere, not this one, but closing this
        # one too is the safe, defensive thing to do.
        wb.close()


def _read_xls_sheets(path) -> list:
    """
    Returns [(sheet_name, rows), ...] for an old-style .xls file, via
    xlrd (already a dependency — requirements.txt — but previously never
    wired up for this brand). xlrd stores a date cell as a bare float
    plus a separate format code rather than handing back a real date the
    way openpyxl does, so every date cell is converted explicitly here
    (xlrd.xldate_as_datetime) — without this, the W/Com commit-date
    columns this file also reads would see unparseable floats instead of
    real dates for every .xls upload.
    """
    import xlrd

    book = xlrd.open_workbook(path)
    sheets = []
    for sheet in book.sheets():
        rows = []
        for r in range(sheet.nrows):
            row_vals = []
            for c in range(sheet.ncols):
                cell = sheet.cell(r, c)
                if cell.ctype == xlrd.XL_CELL_DATE:
                    row_vals.append(xlrd.xldate_as_datetime(cell.value, book.datemode))
                elif cell.ctype in (xlrd.XL_CELL_EMPTY, xlrd.XL_CELL_BLANK):
                    row_vals.append(None)
                elif cell.ctype == xlrd.XL_CELL_TEXT and cell.value == "":
                    row_vals.append(None)
                elif cell.ctype == xlrd.XL_CELL_NUMBER and cell.value == int(cell.value):
                    # openpyxl hands back a whole-number cell as a plain
                    # int (not 21.0) — matched here so the "Free"/"Cube"
                    # columns behave identically whichever engine read them.
                    row_vals.append(int(cell.value))
                else:
                    row_vals.append(cell.value)
            rows.append(tuple(row_vals))
        sheets.append((sheet.name, rows))
    return sheets


def _read_workbook_sheets(path) -> list:
    """Dispatches to the xlrd or openpyxl reader based on the file's own
    signature bytes (see _is_legacy_xls) — never on its extension/name."""
    if _is_legacy_xls(path):
        return _read_xls_sheets(path)
    return _read_xlsx_sheets(path)


def extract_workbook(workbook_path) -> pd.DataFrame:
    """
    Reads every sheet in the workbook — old-style .xls or modern
    .xlsx/.xlsm, whichever this file actually is — and combines them into
    one supplier dataframe. If the same code somehow appears in more than
    one sheet, keeps the first occurrence and drops the rest — same "warn
    via dedup, don't crash" convention as Homebrands' multi-file merge
    (checked against the actual file this was built for: 555 rows
    extracted across all 19 sheets, zero collisions).
    """
    sheets = _read_workbook_sheets(workbook_path)
    dfs = [extract_sheet(rows, name) for name, rows in sheets]

    if not dfs:
        return pd.DataFrame(columns=[PRODUCT_CODE_COL, ON_HAND_COL, NEXT_AVAILABLE_COL])

    combined = pd.concat(dfs, ignore_index=True)
    combined = combined.drop_duplicates(subset=[PRODUCT_CODE_COL], keep="first")
    return combined


def _count_sheets(workbook_path) -> int:
    """Sheet count for the summary string."""
    return len(_read_workbook_sheets(workbook_path))


def process_and_save(workbook_path, brand_id: int, brand_name: str, output_folder: str, source: str = "manual") -> str:
    """
    Full "do everything and save" entry point — combines every sheet,
    runs the completely standard match() / build_cfs_import() pipeline
    (this brand needs no custom matching logic, same as Homebrands), and
    saves output files exactly like every other brand.

    This is the ONE place both app.py (manual upload) and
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
    from pathlib import Path

    started_at = time.monotonic()

    supplier_df = extract_workbook(workbook_path)
    if supplier_df.empty:
        raise ValueError(
            "No usable rows found in the workbook — no sheet had both a "
            "recognisable Code column and a Free Stock column."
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
        f"{len(supplier_df)} rows from {_count_sheets(workbook_path)} sheet(s), "
        f"{len(cfs_matched)} matched, {len(cfs_unmatched)} unmatched — saved to {save_dir}"
    )
