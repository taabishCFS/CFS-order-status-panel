"""
processors/exclusive_sofas.py
--------------------------------
Brand 307 — Exclusive Sofas and Chairs.

Completely different shape from every other brand in this tool:
  - No product code from the supplier at all — just a PDF "lead time
    statement" listing collection/colour/mechanism + a lead time.
  - No manual upload / column-mapping step needed (and none should
    ever be created for this brand — there's no supplier column to
    map, every rule lives in this file's code instead).
  - Froogle-side data comes from the normal fetch_brand_data(307) API
    call, same as every other brand — just with one extra column
    (Product Name) that api_fetcher.py now also captures, since this
    brand needs it for matching and nothing else previously did.
  - Stock status isn't derived from a quantity at all — it's derived
    by comparing the SUPPLIER's current lead time against what CFS has
    already promised customers (Delivery Time, e.g. "1-2 Weeks") for
    that specific product:
        supplier lead time (worst case) <= promised time -> IN STOCK
        supplier lead time (worst case) >  promised time -> OUT OF STOCK
    (equal counts as IN STOCK — the supplier can still meet the promise)

Matching supplier rows to Froogle products, with no code to join on:
  Every significant word in the supplier's row name (e.g. "Gabrielle
  Modular Corner Charcoal") must appear somewhere in the Froogle
  product's name. Checked one-directionally — Froogle's name is always
  more verbose (includes "Sofa", "Leather", seater count, etc.) and
  that's fine, only the supplier's own words need to be found. This
  naturally handles "ignore seater count" for free: seater info only
  ever appears as EXTRA content on the Froogle side, so it's never
  required to match anything and never gets in the way. One supplier
  row can (and often does) match several seater/set-size variants.

Output matches the exact same schema as every other brand's CFS
import CSV (build_cfs_import in stock_matcher.py):
    vSKU | Item Num | Next Available | inOutStock | OnHand | Delivery Time
"Next Available" and "OnHand" don't apply to this brand (no restock
date or quantity concept here) — left blank, same as any other brand
would for a field this tool can't otherwise determine.
"""
import re
import pandas as pd

WEEKS_PATTERN = re.compile(r"(\d+)\s*(?:-\s*(\d+))?\s*WEEKS", re.IGNORECASE)
STOPWORDS = {"NEW", "AND", "THE"}


def parse_weeks(lead_time_text: str, notes_text: str = ""):
    """
    Worst-case (upper bound) number of weeks from a lead-time cell like
    '1 - 2 WEEKS', '8 WEEKS', or 'VARIOUS' (falls back to searching the
    notes column for a quoted figure, e.g. 'PLEASE QUOTE 8 WEEKS').
    Returns None if nothing parseable was found anywhere — callers
    should leave status untouched rather than guess in that case.
    """
    text = (lead_time_text or "").strip()
    if text.upper() != "VARIOUS":
        m = WEEKS_PATTERN.search(text)
        if m:
            lo = int(m.group(1))
            hi = int(m.group(2)) if m.group(2) else lo
            return max(lo, hi)
        return None

    m = WEEKS_PATTERN.search(notes_text or "")
    if m:
        lo = int(m.group(1))
        hi = int(m.group(2)) if m.group(2) else lo
        return max(lo, hi)
    return None


def parse_promised_weeks(delivery_time_text: str):
    """Same worst-case-weeks parsing, applied to Froogle's OWN promised
    Delivery Time for a product (e.g. '1-2 Weeks')."""
    return parse_weeks(delivery_time_text)


def resolve_status(supplier_weeks, promised_weeks) -> str:
    """Equal counts as IN STOCK — the supplier can still meet the promise."""
    if supplier_weeks is None or promised_weeks is None:
        return ""
    return "IN STOCK" if supplier_weeks <= promised_weeks else "OUT OF STOCK"


def _tokenize(text: str) -> set:
    text = re.sub(r"[^\w\s]", " ", (text or "").upper())
    return {t for t in text.split() if t and t not in STOPWORDS}


def match_products(supplier_row_name: str, products_df: pd.DataFrame) -> pd.DataFrame:
    """
    Every significant word in the supplier row's name must appear in a
    Froogle product's "Product Name". One supplier row can match
    several rows (different seater counts / set sizes of the same
    collection, colour, and mechanism).
    """
    needed = _tokenize(supplier_row_name)
    mask = products_df["Product Name"].apply(lambda n: needed <= _tokenize(n))
    return products_df[mask]


def extract_leadtime_table(pdf_path) -> list:
    """
    Parses the 3-column (name | lead time | notes) layout of the
    Exclusive Sofas and Chairs PDF into a clean list of dicts.

    Uses tolerance-based line clustering rather than round(top) —
    naive rounding can split one logical row exactly across a
    rounding boundary (seen for real on this PDF: one word at
    top=303.3 rounds to 303, another word belonging to the SAME row
    at top=303.5 rounds to 304 — Python's round-half-to-even) and
    silently drop the row. A small tolerance window avoids that.
    """
    import pdfplumber

    with pdfplumber.open(pdf_path) as pdf:
        page = pdf.pages[0]
        words = sorted(page.extract_words(), key=lambda w: w["top"])

    lines = []
    current_line, current_top = [], None
    TOLERANCE = 3
    for w in words:
        if current_top is None or abs(w["top"] - current_top) <= TOLERANCE:
            current_line.append(w)
            if current_top is None:
                current_top = w["top"]
        else:
            lines.append(current_line)
            current_line, current_top = [w], w["top"]
    if current_line:
        lines.append(current_line)

    rows = []
    for line_words in lines:
        line_words = sorted(line_words, key=lambda w: w["x0"])
        name_parts, lead_parts, notes_parts = [], [], []
        for w in line_words:
            # Column boundaries measured directly from this PDF's layout.
            if w["x0"] < 200:
                name_parts.append(w["text"])
            elif w["x0"] < 300:
                lead_parts.append(w["text"])
            else:
                notes_parts.append(w["text"])
        name = " ".join(name_parts).strip()
        lead = " ".join(lead_parts).strip()
        notes = " ".join(notes_parts).strip()
        if name and lead:
            rows.append({"name": name, "lead_time": lead, "notes": notes})
    return rows


def process(pdf_path, products_df: pd.DataFrame) -> dict:
    """
    Full pipeline: parse the PDF, match each row to every applicable
    Froogle product, compute IN STOCK / OUT OF STOCK for each match,
    and build the standard CFS import CSV (same schema every other
    brand uses).

    Products with no matching supplier row, or an unparseable lead
    time on either side, are left OUT of the matched output — same
    convention as every other brand's "unmatched" bucket — rather than
    guessing a status for them.

    Returns a dict with:
        matched_df, unmatched_df — ready to concat + export_csv(),
                                    identical convention to every other
                                    brand's build_cfs_import() output
        match_log                — one row per (supplier row, matched
                                    product) pair, for a human to
                                    sanity-check match quality
        unmatched_supplier_rows  — PDF rows that matched NO product at
                                    all (worth a manual look)
    """
    rows = extract_leadtime_table(pdf_path)

    matched_product_ids = set()
    match_log = []
    unmatched_rows = []
    output_rows = []

    for row in rows:
        supplier_weeks = parse_weeks(row["lead_time"], row["notes"])
        matches = match_products(row["name"], products_df)
        if matches.empty:
            unmatched_rows.append(row)
            continue

        for _, product in matches.iterrows():
            promised_weeks = parse_promised_weeks(product.get("Delivery Time", ""))
            status = resolve_status(supplier_weeks, promised_weeks)

            match_log.append({
                "supplier_row": row["name"],
                "supplier_lead_time": row["lead_time"],
                "SKU": product.get("SKU"),
                "Product Name": product.get("Product Name"),
                "supplier_weeks": supplier_weeks,
                "promised_weeks": promised_weeks,
                "resolved_status": status or "(couldn't compare — missing a parseable lead time on one side)",
            })

            if not status:
                continue  # couldn't compare — leave this product out of the matched output entirely

            matched_product_ids.add(product["Product Id"])
            output_rows.append({
                "vSKU":           product.get("SKU", ""),
                "Item Num":       product.get("Product Code", ""),
                "Next Available": "",  # no restock-date concept for this brand
                "inOutStock":     status,
                "OnHand":         "",  # no quantity concept for this brand
                "Delivery Time":  product.get("Delivery Time", "") if status == "IN STOCK" else "",
            })

    matched_df = pd.DataFrame(output_rows, columns=[
        "vSKU", "Item Num", "Next Available", "inOutStock", "OnHand", "Delivery Time"
    ])

    unmatched_products = products_df[~products_df["Product Id"].isin(matched_product_ids)]
    unmatched_df = pd.DataFrame({
        "vSKU":           unmatched_products["SKU"],
        "Item Num":       unmatched_products["Product Code"],
        "Next Available": "",
        "inOutStock":     "",
        "OnHand":         "",
        "Delivery Time":  "",
    })

    return {
        "matched_df": matched_df,
        "unmatched_df": unmatched_df,
        "match_log": match_log,
        "unmatched_supplier_rows": unmatched_rows,
    }


def process_and_save(pdf_path, brand_id: int, brand_name: str, output_folder: str) -> str:
    """
    Full "do everything and save" entry point — fetches this brand's
    current Froogle data, runs the PDF through process(), and saves
    the output files exactly like every other brand (same folder, same
    filename convention, same collision handling).

    This is the ONE place both app.py (manual PDF upload button) and
    process_email_folder.py (PDF dropped in the email folder) call
    into — so there's a single source of truth for "how does Exclusive
    Sofas actually get processed", not two separately-maintained copies.

    Returns a summary string, same contract as
    process_email_folder.process_one_file() — raises on failure,
    caller decides what to do with the file.
    """
    import pandas as pd
    from utils.api_fetcher import fetch_brand_data
    from utils.file_handler import export_csv
    from utils.excel_exporter import export_xlsx
    from utils.output_saver import save_output_files

    products_df, _variants_df = fetch_brand_data(brand_id)
    if "Product Name" not in products_df.columns:
        raise ValueError(
            "products_df has no 'Product Name' column — api_fetcher.py "
            "needs the Product Name fix for brand 307 matching to work."
        )

    result = process(pdf_path, products_df)
    matched_df = result["matched_df"]
    unmatched_df = result["unmatched_df"]

    if matched_df.empty:
        raise ValueError(
            f"Matched 0 products against the PDF — {len(result['unmatched_supplier_rows'])} "
            f"PDF row(s) had no matching product at all. Check match_log / "
            f"unmatched_supplier_rows for why (likely a naming mismatch the "
            f"word-matcher couldn't bridge)."
        )

    cfs_import_bytes = export_csv(pd.concat([matched_df, unmatched_df], ignore_index=True))

    # "Froogle_Products_Updated" file, same role as every other brand's —
    # a snapshot of the Froogle product data with the freshly resolved
    # status baked in, built from the same products_df fetch() already
    # returned (now carrying whatever stock status this run computed).
    froogle_snapshot = products_df.rename(columns={
        "Product Name": "Name", "Product Code": "Product Code", "SKU": "SKU",
    })
    froogle_bytes = export_xlsx(froogle_snapshot)

    output_folder_path, saved_paths = save_output_files(
        brand_name, brand_id, output_folder,
        {
            "cfs_import_bytes": cfs_import_bytes,
            "froogle_bytes": froogle_bytes,
            "has_variants": False,
        },
    )

    matched_count = len(matched_df)
    unmatched_count = len(unmatched_df)
    no_match_count = len(result["unmatched_supplier_rows"])
    return (
        f"{matched_count} matched, {unmatched_count} unmatched products, "
        f"{no_match_count} PDF row(s) with no product match — saved to {output_folder_path}"
    )
