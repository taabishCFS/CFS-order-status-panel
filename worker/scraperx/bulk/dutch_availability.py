"""User-agreed estimates for Dutch Imports supplier restock wording."""
import calendar
import re
from datetime import date,datetime

_MONTHS={name.lower():number for number,name in enumerate(calendar.month_name) if name}
_PATTERN=re.compile(r"\b(?:(early|mid|end|late)\s*[- ]?\s*)?("+'|'.join(_MONTHS)+r")(?:\s+(\d{4}))?\b",re.I)

def next_available(wording,retrieved):
    raw=str(wording or '')
    if re.search(r'coming\s+soon',raw,re.I):return None
    matches=list(_PATTERN.finditer(raw))
    if len(matches)!=1:return None
    part,month,year=matches[0].groups()
    day={'early':10,'mid':20,'end':30,'late':30}.get((part or '').lower(),20)
    month=_MONTHS[month.lower()]
    reference=None
    if year:year=int(year)
    else:
        try:reference=datetime.fromisoformat(str(retrieved).replace('Z','+00:00')).date()
        except (ValueError,TypeError):return None
        year=reference.year
    try:
        result=date(year,month,min(day,calendar.monthrange(year,month)[1]))
        if reference and result<reference:
            year+=1;result=date(year,month,min(day,calendar.monthrange(year,month)[1]))
        return result
    except ValueError:return None

def normalize_availability(row):
    result=row.copy()
    converted=next_available(row.get('Restock Date'),row.get('Retrieved UTC'))
    result['Next Available']=converted or ''
    if converted:
        note='Next Available estimated from supplier Restock Date: Early=10, Month-only/Mid=20, End/Late=30 (February capped at month end); missing year uses the next upcoming date from collection. Not a confirmed delivery date.'
        notes=row.get('Data Notes','') or ''
        if note not in notes:result['Data Notes']=' '.join(filter(None,[notes,note]))
    return result
