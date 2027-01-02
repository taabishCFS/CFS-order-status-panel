"""Garden Trading stock labels and the agreed estimated delivery dates."""
import calendar
import re
from datetime import date, datetime

from .core import AccuracyError

_MONTHS = {name.lower(): number for number, name in enumerate(calendar.month_name) if name}
_DELIVERY = re.compile(r"\b(early|mid|late)\s+(" + "|".join(_MONTHS) + r")(?:\s+(\d{4}))?\b", re.I)


def delivery_date(wording, retrieved):
    """Map early/mid/late to 10/20/30; missing year uses collection date."""
    matches = list(_DELIVERY.finditer(str(wording)))
    if not matches:
        return None
    if len(matches) != 1:
        raise AccuracyError('Garden Trading delivery wording contains multiple dates; needs review.')
    part, month, explicit_year = matches[0].groups()
    day = {'early': 10, 'mid': 20, 'late': 30}[part.lower()]
    month = _MONTHS[month.lower()]
    reference = None
    if explicit_year:
        year = int(explicit_year)
    else:
        try:
            reference = datetime.fromisoformat(str(retrieved).replace('Z', '+00:00')).date()
        except (TypeError, ValueError):
            raise AccuracyError('Garden Trading collection date missing; cannot determine delivery year.') from None
        year = reference.year
    try:
        result = date(year, month, min(day, calendar.monthrange(year, month)[1]))
        if reference is not None and result < reference:
            year += 1
            result = date(year, month, min(day, calendar.monthrange(year, month)[1]))
        return result
    except ValueError:
        raise AccuracyError('Garden Trading delivery date is invalid; needs review.') from None


def normalize_availability(row):
    """Return a copy so saved supplier responses and checkpoints remain intact."""
    result = row.copy()
    raw = str(row.get('Stock Status') or '').strip()
    if re.search(r'\bpre[ -]?order\b', raw, re.I):
        result['Stock Status'] = 'Out of Stock'
        if not row.get('Expected Back Date'):
            estimated = delivery_date(raw, row.get('Retrieved UTC'))
            if estimated is not None:
                result['Expected Back Date'] = estimated
                note = ('Supplier availability: ' + raw + '. Expected Back Date estimated using '
                        'Early=10, Mid=20, Late=30 (February uses its last day); '
                        'missing year uses the next upcoming date from collection. Not a confirmed delivery date.')
            else:
                note = 'Supplier availability: ' + raw + '. No supported delivery date stated; Expected Back Date left blank.'
            result['Data Notes'] = ' '.join(filter(None, [row.get('Data Notes', ''), note]))
    elif re.fullmatch(r'out of stock', raw, re.I):
        result['Stock Status'] = 'Out of Stock'
    elif re.fullmatch(r'in stock(?:\s+available for dispatch)?', raw, re.I):
        result['Stock Status'] = 'In Stock'
    else:
        # Preserve supplier wording exactly. An unfamiliar label must be visible
        # for review, but it must not prevent exporting every other verified row.
        result['Data Notes'] = ' '.join(filter(None, [row.get('Data Notes', ''),
            'Unrecognised supplier stock wording retained verbatim; needs review: ' + raw]))
    return result
