"""
date_normaliser.py
------------------
Converts free-text date strings to DD/MM/YYYY format.

Rules:
  "Early [Month]"  → 10/MM/YYYY
  "Mid [Month]"    → 20/MM/YYYY
  "End [Month]"    → last day of month
  Proper dates     → reformat to DD/MM/YYYY, strip time
  "NA" / blank     → ""
  Anything else    → ""
"""

import re
from datetime import datetime, date
import calendar

MONTHS = {
    "january": 1, "jan": 1,
    "february": 2, "feb": 2,
    "march": 3, "mar": 3,
    "april": 4, "apr": 4,
    "may": 5,
    "june": 6, "jun": 6,
    "july": 7, "jul": 7,
    "august": 8, "aug": 8,
    "september": 9, "sep": 9, "sept": 9,
    "october": 10, "oct": 10,
    "november": 11, "nov": 11,
    "december": 12, "dec": 12,
}

CURRENT_YEAR = datetime.now().year

# Date formats to try when parsing proper dates
DATE_FORMATS = [
    "%d/%m/%Y", "%d-%m-%Y", "%Y-%m-%d", "%Y/%m/%d",
    "%d/%m/%y", "%d-%m-%y",
    "%d %B %Y", "%d %b %Y",
    "%B %d, %Y", "%b %d, %Y",
    "%d.%m.%Y",
]


def _last_day(month: int, year: int) -> int:
    return calendar.monthrange(year, month)[1]


def _guess_year(month: int) -> int:
    """If month is in the past this year, assume next year."""
    now = datetime.now()
    if month < now.month:
        return now.year + 1
    return now.year


def normalise_date(value) -> str:
    """
    Convert any date-like value to DD/MM/YYYY string.
    Returns "" if value cannot be interpreted as a date.
    """
    if value is None:
        return ""

    text = str(value).strip()

    if not text or text.upper() in ("NA", "N/A", "NONE", "NAN", "-"):
        return ""

    text_lower = text.lower()

    # --- Early / Mid / End patterns ---
    for prefix, day_fn in [
        (r"early\s+(of\s+)?", lambda m, y: 10),
        (r"mid\s+(of\s+)?",   lambda m, y: 20),
        (r"end\s+(of\s+)?",   lambda m, y: _last_day(m, y)),
        (r"start\s+(of\s+)?", lambda m, y: 1),
        (r"beginning\s+of\s+", lambda m, y: 1),
    ]:
        for month_name, month_num in MONTHS.items():
            pattern = prefix + month_name + r"(\s+(\d{4}))?$"
            match = re.search(pattern, text_lower)
            if match:
                year_str = match.group(2)
                year = int(year_str) if year_str else _guess_year(month_num)
                day = day_fn(month_num, year)
                return f"{day:02d}-{month_num:02d}-{year}"

    # --- "Month Year" pattern e.g. "July 2026" ---
    for month_name, month_num in MONTHS.items():
        pattern = r"^" + month_name + r"\s+(\d{4})$"
        match = re.search(pattern, text_lower)
        if match:
            year = int(match.group(1))
            return f"01-{month_num:02d}-{year}"

    # --- Try parsing as a proper date ---
    # Strip time component if present
    text_clean = re.sub(r"\s+\d{2}:\d{2}(:\d{2})?(\.\d+)?$", "", text).strip()

    for fmt in DATE_FORMATS:
        try:
            dt = datetime.strptime(text_clean, fmt)
            return dt.strftime("%d-%m-%Y")
        except ValueError:
            continue

    # --- Numeric date patterns e.g. "20-07-2026" or "20/07/2026" ---
    match = re.match(r"^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})$", text_clean)
    if match:
        d, m, y = int(match.group(1)), int(match.group(2)), int(match.group(3))
        if y < 100:
            y += 2000
        try:
            date(y, m, d)
            return f"{d:02d}-{m:02d}-{y}"
        except ValueError:
            pass

    # --- Last resort: a date-shaped fragment buried inside a longer
    # sentence, e.g. "Next availability 26/09/26 - Qty 20" or
    # "ETA 04/07/2026 (subject to change)". Every check above requires the
    # WHOLE cell to be a date; suppliers routinely wrap the date in extra
    # words instead, so as a final fallback pull out the first date-shaped
    # substring anywhere in the text rather than giving up. This makes
    # date parsing supplier-format-agnostic instead of needing a new
    # special case written for every supplier that does this. ---
    embedded_numeric = re.search(r"(?<!\d)(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})(?!\d)", text_clean)
    if embedded_numeric:
        d, m, y = int(embedded_numeric.group(1)), int(embedded_numeric.group(2)), int(embedded_numeric.group(3))
        if y < 100:
            y += 2000
        try:
            date(y, m, d)
            return f"{d:02d}-{m:02d}-{y}"
        except ValueError:
            pass

    for month_name, month_num in MONTHS.items():
        embedded_named = re.search(
            r"(?<!\d)(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?" + month_name + r"\s+(\d{4})(?!\d)",
            text_lower,
        )
        if embedded_named:
            d, y = int(embedded_named.group(1)), int(embedded_named.group(2))
            try:
                date(y, month_num, d)
                return f"{d:02d}-{month_num:02d}-{y}"
            except ValueError:
                pass

    # Could not parse — return blank
    return ""


def is_date_in_past(value) -> bool:
    """
    Return True if `value` normalises to a real calendar date that is
    strictly before today. Blank/unparseable values return False — we
    only flag dates we can actually confirm are stale, never guess.
    """
    normalised = normalise_date(value)
    if not normalised:
        return False
    try:
        parsed = datetime.strptime(normalised, "%d-%m-%Y").date()
    except ValueError:
        return False
    return parsed < date.today()


def is_date_too_far_future(value, max_days: int = 365) -> bool:
    """
    True if the date is more than `max_days` days from today. Suppliers
    sometimes put an ETA years out (2030+), which is impractical to show
    as a "next available" date — treat it the same way as a stale past
    date: don't print it rather than showing something misleadingly far
    out. Default cap is 12 months.
    """
    normalised = normalise_date(value)
    if not normalised:
        return False
    try:
        parsed = datetime.strptime(normalised, "%d-%m-%Y").date()
    except ValueError:
        return False
    return (parsed - date.today()).days > max_days


def latest_date(values) -> str:
    """
    Given a list of date-like values, return the latest (furthest in the
    future) one as a normalised DD-MM-YYYY string. Blank/unparseable
    values are ignored. Returns "" if none of the values parse.

    Used for set/bundle products (e.g. a sofa set made of two supplier
    codes) — if both components are out of stock with different restock
    dates, the set as a whole can't be back in stock before the LATER
    of the two dates.
    """
    parsed = []
    for v in values:
        normalised = normalise_date(v)
        if not normalised:
            continue
        try:
            parsed.append(datetime.strptime(normalised, "%d-%m-%Y").date())
        except ValueError:
            continue
    if not parsed:
        return ""
    return max(parsed).strftime("%d-%m-%Y")
