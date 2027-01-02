"""Preserve supplier availability text and derive ISO-week Fridays for Excel."""
import re
from datetime import date

DATE_FIELDS=('Next Available Date','Back in Stock Date','Restock Date','Expected Back Date','Next Delivery Date')
WEEK_FIELDS=('Restock Week','Available from Week','Website Stock Status','Stock Status')


def week_friday(value):
    text=str(value or '').strip()
    matches=[]
    for pattern,year_first in [
        (r'(?<!\d)(\d{4})\s*[-/]\s*W\s*(\d{1,2})(?!\d)',True),
        (r'(?<!\w)(?:w|week|kw)\s*(\d{1,2})\s*[/.-]\s*(\d{4})(?!\d)',False),
        (r'(?<!\w)(?:week|kw)\s*(\d{1,2})\s+(\d{4})(?!\d)',False)]:
        for match in re.finditer(pattern,text,re.I):
            year,week=(int(match[1]),int(match[2])) if year_first else (int(match[2]),int(match[1]))
            matches.append((year,week))
    bare=re.fullmatch(r'(\d{4})-(\d{1,2})',text)
    if bare:matches.append((int(bare[1]),int(bare[2])))
    mentioned=re.findall(r'(?<!\w)(?:w|week|kw)\s*(\d{1,2})(?!\d)',text,re.I)
    if len(set(mentioned))>1:return None
    if not matches or len(set(matches))!=1:return None
    try:return date.fromisocalendar(matches[0][0],matches[0][1],5)
    except ValueError:return None


def with_friday_column(headers,rows):
    headers=list(headers)
    source=next((name for name in DATE_FIELDS if name in headers),None)
    if source is None:
        if not any(week_friday(row.get(name)) is not None for row in rows for name in WEEK_FIELDS):return headers,rows
        source='Next Available Date'
        position=headers.index('Stock Status')+1 if 'Stock Status' in headers else len(headers)
        headers.insert(position,source)
    prepared=[];has_week=False
    for original in rows:
        row=original.copy()
        candidates=[source]+list(WEEK_FIELDS)
        raw=next((row.get(name) for name in candidates if week_friday(row.get(name)) is not None),None)
        converted=week_friday(raw)
        if converted is not None:
            has_week=True
            if not row.get(source):row[source]=raw
            row['Next Available']=converted
            note='Next Available is the ISO week Friday, derived from supplier week text.'
            notes=row.get('Data Notes','') or ''
            if note not in notes:row['Data Notes']=' '.join(filter(None,[notes,note]))
        else:row['Next Available']=''
        prepared.append(row)
    if 'Next Available' not in headers and (has_week or 'Restock Week' in headers):
        headers.insert(headers.index(source)+1,'Next Available')
    return headers,prepared
