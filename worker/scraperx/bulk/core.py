from __future__ import annotations

import hashlib
import csv
import json
import os
import re
import time
import base64
from contextvars import ContextVar
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urljoin, urlparse

import requests
from bs4 import BeautifulSoup
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill

from scraper_common import load_credentials
from secure_storage import load_secure, save_secure
from .availability import with_friday_column

RETRIEVED = ContextVar('retrieved', default=None)
FROM_CACHE = ContextVar('from_cache', default=False)

LOGIN = {
    'richmond_interiors': ('https://www.richmondinteriors.nl/', 'account', 'token'),
    'dutch_imports': ('https://www.dutchimports.co.uk/login', 'login', 'password'),
    'jolipa': ('https://www.jolipa.com/en/login/', 'login[email]', 'login[password]'),
    'house_nordic': ('https://b2b.housenordic.dk/en/login', 'Login', 'Password'),
    'libra_interiors': ('https://librainteriors.com/login/', 'username', 'password'),
    'living_furn': ('https://www.livingfurn.nl/en/customer/account/login/', 'login[username]', 'login[password]'),
    'garden_trading': ('https://www.gardentradingwholesale.com/login.php', 'login_email', 'login_pass'),
}


class AccuracyError(RuntimeError):
    pass


def text(node):
    return node.get_text(' ', strip=True) if node else ''


def soup(html):
    return BeautifulSoup(html, 'html.parser')


def present(value):
    return value is not None and str(value).strip().lower() not in ('', 'none', 'null', 'n/a')


def require(value, message):
    if not value:
        raise AccuracyError(message)
    return value


def utcnow():
    return datetime.now(timezone.utc).isoformat(timespec='seconds')


def write_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + '.tmp')
    tmp.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding='utf-8')
    tmp.replace(path)


def same_host(url, base):
    target = urljoin(base, url)
    if urlparse(target).scheme == 'http' and urlparse(target).netloc == urlparse(base).netloc:
        # Some supplier redirects advertise HTTP. Keep every request on HTTPS.
        target = 'https:' + target[len('http:'):]
    require(urlparse(target).scheme == 'https' and urlparse(target).netloc == urlparse(base).netloc,
            'Supplier link changed host; stopped before sending account credentials.')
    return target


class Client:
    def __init__(self, brand):
        self.brand = brand
        self.base = LOGIN[brand][0]
        self.session = requests.Session()
        self.requests = 0
        self.authenticated = False
        self.cache = {}
        self.cache_enabled = False
        self.cache_resume = False
        self.cache_hits = 0
        self.last_cache_key = None
        self.live_only = True
        self.session.headers.update({'Cache-Control': 'no-cache', 'Pragma': 'no-cache'})

    def cached_response(self, key):
        self.last_cache_key = key
        entry = self.cache.get(key) if self.cache_resume and not self.live_only else None
        if entry is None:
            return None
        response = requests.Response()
        response.status_code = 200
        response.url = entry['url']
        response._content = base64.b64decode(entry['body'])
        response.encoding = entry['encoding']
        response.headers.update(entry['headers'])
        RETRIEVED.set(entry['retrieved'])
        FROM_CACHE.set(True)
        self.cache_hits += 1
        return response

    def remember_response(self, key, response):
        timestamp = utcnow()
        RETRIEVED.set(timestamp)
        FROM_CACHE.set(False)
        self.last_cache_key = key
        if self.cache_enabled:
            self.cache[key] = {'url':response.url,'body':base64.b64encode(response.content).decode('ascii'),
                              'encoding':response.encoding,'retrieved':timestamp,
                              'headers':{k:v for k,v in response.headers.items() if k.lower() in ('content-type','x-wp-total','x-wp-totalpages')}}
        return response

    def fork(self, independent_login=False):
        """Give a reader its own pool, optionally requiring a separate login."""
        reader = Client(self.brand)
        reader.live_only = self.live_only
        reader.cache_enabled = self.cache_enabled
        reader.cache_resume = self.cache_resume
        reader.cache = self.cache
        if independent_login:
            return reader
        reader.session.headers.update(self.session.headers)
        reader.session.cookies.update(self.session.cookies)
        reader.authenticated = self.authenticated
        return reader

    def request(self, method, url, **kwargs):
        url = same_host(url, self.base)
        safe_path = '/api/v1/products/details/[redacted]' if self.brand == 'richmond_interiors' else urlparse(url).path
        cacheable = self.cache_enabled and (self.authenticated or self.brand == 'libra_interiors')
        key = json.dumps([method.upper(),url,kwargs],sort_keys=True,default=str) if cacheable else None
        if key:
            cached = self.cached_response(key)
            if cached is not None:
                return cached
        # No adapter-level retries of arbitrary POSTs. Callers only use catalogue reads.
        for attempt in range(3):
            self.requests += 1
            try:
                r = self.session.request(method, url, timeout=(15, 60), allow_redirects=False, **kwargs)
                for _ in range(6):
                    if r.status_code not in (301, 302, 303, 307, 308):
                        break
                    location = same_host(r.headers.get('Location', ''), r.url)
                    # Only follow redirects with GET; never forward passwords to a new endpoint.
                    require(r.status_code not in (307, 308) or method.upper() == 'GET',
                            'Login redirect needs browser sign-in.')
                    self.requests += 1
                    r = self.session.get(location, timeout=(15, 60), allow_redirects=False)
                if r.status_code == 429 or r.status_code >= 500:
                    if attempt < 2:
                        wait = min(30, int(r.headers.get('Retry-After', '3')) if r.headers.get('Retry-After','3').isdigit() else 3)
                        time.sleep(wait * (attempt + 1))
                        continue
                require(r.status_code == 200, f'Supplier returned HTTP {r.status_code} at {safe_path}.')
                if self.authenticated:
                    path = urlparse(r.url).path.lower()
                    require('login' not in path and 'lost-password' not in path,
                            'Supplier session expired; previous successful Excel was preserved.')
                if key:
                    return self.remember_response(key,r)
                RETRIEVED.set(utcnow())
                FROM_CACHE.set(False)
                return r
            except requests.RequestException:
                if attempt == 2:
                    raise AccuracyError(f'Network failure at {safe_path}; retry this run.') from None
                time.sleep(2 * (attempt + 1))
        raise AccuracyError('Supplier request failed.')

    def get(self, url, **kwargs):
        return self.request('GET', url, **kwargs)

    def post(self, url, **kwargs):
        return self.request('POST', url, **kwargs)

    def login(self):
        url, userfield, passfield = LOGIN[self.brand]
        creds = load_credentials(self.brand)
        # Start from a clean session: the expired-session guard must not fire on
        # the login page itself when signing in again mid-run.
        self.authenticated = False
        self.session.close()
        self.session = requests.Session()
        self.session.headers.update({'Cache-Control': 'no-cache', 'Pragma': 'no-cache'})
        require(creds.get('username') and creds.get('password'),
                'Save this supplier username and password in Credentials before starting the fast scraper.')
        page = self.get(url)
        doc = soup(page.text)
        form = next((f for f in doc.select('form') if f.find(attrs={'name':userfield})), None)
        require(form is not None, 'Supplier login form changed; cannot verify trade pricing.')
        data = {i['name']:i.get('value','') for i in form.select('input[name],button[name]')
                if i.get('type') in ('hidden','submit')}
        data.update({userfield:creds['username'],passfield:creds['password']})
        if self.brand == 'living_furn':
            require(data.get('form_key'), 'Supplier form key is missing.')
            self.session.cookies.set('form_key', data['form_key'], domain=urlparse(url).hostname, path='/')
        r = self.post(same_host(form.get('action') or url, url), data=data, headers={'Referer':url})
        doc = soup(r.text)
        require(any('logout' in a.get('href','').lower() or 'log out' in text(a).lower()
                    for a in doc.select('a[href]')),
                'Trade login was not confirmed. Sign in on the supplier website and check the saved credentials. No retail-price fallback was used.')
        token = doc.select_one('meta[name="csrf-token"]')
        if token:
            self.session.headers['X-CSRF-TOKEN'] = token.get('content','')
        self.authenticated = True
        print('Trade login confirmed.', flush=True)
        return doc


CACHE_SAVE_SECONDS = 180


def saved_page_state(client, url, sku, has_product, parse):
    """Classify a known product's saved page: ('live', detail) or ('gone', reason).

    Only a missing page, a redirect away, or a page without any product region
    counts as gone. Parsing errors on a real product page still stop the run."""
    if not url:
        return 'gone', 'no saved product page to check'
    url = same_host(url, getattr(client, 'base', url))
    try:
        response = client.get(url)
    except AccuracyError as exc:
        if re.search(r'HTTP (404|410)\b', str(exc)):
            return 'gone', 'saved product page no longer exists (HTTP 404/410)'
        raise
    final = getattr(response, 'url', url) or url
    if urlparse(final).path.rstrip('/') != urlparse(url).path.rstrip('/'):
        return 'gone', f'saved product page now redirects to {urlparse(final).path}'
    doc = soup(response.text)
    if not has_product(doc):
        return 'gone', 'saved product page no longer shows a product'
    detail = parse(response, url)
    if str(detail.get('SKU')) != str(sku):
        return 'gone', f'saved product page now shows a different product ({detail.get("SKU")})'
    return 'live', detail


def discontinued_limit(known_count):
    # Many "discontinued" products in one run points to a site/search fault.
    return max(25, int(known_count * 0.02))


class Run:
    def __init__(self, brand, headers, output, sample=0):
        RETRIEVED.set(None)
        FROM_CACHE.set(False)
        self.brand, self.headers, self.output, self.sample = brand, headers, Path(output), sample
        self.rows, self.issues, self.checks = [], [], []
        self.started = utcnow()
        self.run_id = os.environ.get('SCRAPER_RUN_ID', '')
        self.resume = os.environ.get('SCRAPER_RESUME') == '1' and not sample
        self.started_clock = time.monotonic()
        self.client = Client(brand)
        self.complete = False
        self.failure = ''
        self.scope = ''
        self.discovery = {}
        self.saved_rows = []
        self.cache_path = Path.cwd()/f'{brand}_resume_cache.json'
        self.account = hashlib.sha256(json.dumps(load_credentials(brand) if brand != 'libra_interiors' else {},sort_keys=True).encode()).hexdigest()
        self.resume_state_path = Path.cwd()/f'{brand}_resume_state.json'
        self._cache_saved_at = None
        self.client.cache_enabled = not bool(sample)
        self.client.live_only = not self.resume
        self.client.cache_resume = self.resume
        if self.resume:
            try:
                require(self.cache_path.exists(),'No saved progress is available. Start a fresh run.')
                saved = load_secure(self.cache_path)
                require(saved.get('brand')==brand and saved.get('version')==2 and isinstance(saved.get('responses'),dict) and saved['responses'],
                        'Saved progress cannot be used. Start a fresh run.')
                require(saved.get('account')==self.account,'Supplier credentials changed. Start a fresh run.')
                self.client.cache = saved['responses']
                self.saved_rows = saved.get('rows',[])
                self.started = saved.get('started') or self.started
            except (AccuracyError,RuntimeError,OSError,ValueError) as exc:
                self.failure=str(exc)

    def issue(self, sku, field, reason, severity='warning'):
        self.issues.append({'SKU':str(sku),'Field':field,'Reason':reason,'Severity':severity})

    def check(self, sku, fields, result='matched'):
        self.checks.append({'SKU':str(sku),'Fields':', '.join(fields),'Result':result,'Checked UTC':utcnow()})

    def checkpoint(self, force=False):
        try:
            self._checkpoint(force)
        except OSError as exc:
            raise AccuracyError('Cannot save recovery checkpoint: insufficient storage or folder write access. Free disk space and retry; previous checkpoint was preserved.') from exc

    def _checkpoint(self, force=False):
        if not self.rows and not self.client.cache:
            return  # Preserve previous progress when no catalogue data was retrieved.
        if self.rows:
            write_json(Path.cwd() / f'{self.brand}_bulk_checkpoint.json', {'brand':self.brand,'run_id':self.run_id,'started':self.started,
                       'rows':self.rows,'discovery':self.discovery,'issues':self.issues})
        due = (force or self._cache_saved_at is None
               or time.monotonic() - self._cache_saved_at >= CACHE_SAVE_SECONDS)
        if self.client.cache_enabled and self.client.cache and due:
            # The resume cache is hundreds of MB; rewriting it every few products
            # wasted run time and disk. Rows above are still saved every time.
            self._cache_saved_at = time.monotonic()
            save_secure(self.cache_path,{'version':2,'brand':self.brand,'account':self.account,'started':self.started,'responses':self.client.cache.copy(),'rows':self.rows})
            write_json(self.resume_state_path,{'brand':self.brand,'rows':len(self.rows),'requests':len(self.client.cache),'complete':False})
        if self.client.cache_hits:
            self.discovery['resumed_rows']=sum(bool(r.get('_resumed')) for r in self.rows)

    def status(self, state, output=''):
        return {'brand':self.brand,'run_id':self.run_id,'state':state,'started_utc':self.started,'finished_utc':utcnow(),
                'seconds':round(time.monotonic()-self.started_clock,2),'rows':len(self.rows),
                'requests':self.client.requests,'sample':self.sample,'scope':self.scope,
                'issues':len(self.issues),'checks':len(self.checks),'output':str(output),'error':self.failure,
                'resumed_rows':self.discovery.get('resumed_rows',0),
                **({'api_products_scanned':self.discovery.get('fetched_products',0),
                    'excluded_not_purchasable':self.discovery.get('excluded_not_purchasable',0)} if self.brand=='libra_interiors' else {}),
                **({'recovered_by_search':self.discovery.get('recovered_by_search',0),
                    'excluded_by_minimum_order':self.discovery.get('excluded_by_existing_filter',0)} if self.brand=='jolipa' else {}),
                'freshness_policy':('resumed snapshot; completed requests reused with original retrieval timestamps' if self.resume else 'live-only; no saved prices or availability reused'),
                'resumed':self.resume,
                'note':'Each product is a snapshot at its Retrieved UTC timestamp. Data can change after retrieval; unavailable website values are blank.'
                       + (' Resumed rows retain their original retrieval timestamps and were not refreshed in this run.' if self.discovery.get('resumed_rows') else '')}

    def finish(self):
        errors = any(i['Severity'] == 'error' for i in self.issues)
        successful = self.complete and not self.failure and not errors and bool(self.rows) and not self.sample
        state = 'complete_with_warnings' if successful and self.issues else 'complete' if successful else 'sample' if self.sample and not self.failure and not errors else 'incomplete'
        path = self.output if successful else self.output.with_name(self.output.stem + ('.sample' if state == 'sample' else '.partial') + '.xlsx')
        self.output.parent.mkdir(parents=True, exist_ok=True)
        metadata = self.status(state, path if self.rows else '')
        if self.rows:
            try:
                export_workbook(path, self.headers, self.rows, metadata, self.issues, self.checks,
                                self.discovery.get('minimum_order_exclusions') if self.brand=='jolipa' else None)
            except Exception as exc:
                state = 'incomplete'
                successful = False
                csv_path = path.with_suffix('.csv')
                cause = (f'the file is open or the folder is not writable' if isinstance(exc,PermissionError)
                         else f'export failed ({type(exc).__name__}: {exc})')
                try:
                    export_csv(csv_path, self.headers, self.rows)
                    self.failure = f'Cannot save {path.name}: {cause}. Raw partial data saved as {csv_path.name}.'
                    metadata = self.status(state, csv_path)
                except Exception as csv_exc:
                    self.failure = (f'Cannot save {path.name}: {cause}. CSV fallback also failed '
                                    f'({type(csv_exc).__name__}).')
                    metadata = self.status(state,'')
        try:
            write_json(self.output.with_suffix('.status.json'), metadata)
        except (OSError, ValueError):
            self.failure = 'Cannot save run status report; check folder write access and disk space.'
            print(self.failure, flush=True)
            return 2
        if successful and self.resume_state_path.exists():
            write_json(self.resume_state_path,{'brand':self.brand,'rows':len(self.rows),'complete':True})
        print(f"{state.upper()}: {len(self.rows)} rows, {metadata['seconds']}s, {metadata['requests']} requests.",flush=True)
        if metadata['output']:
            print(f"Saved file: {metadata['output']}",flush=True)
        if self.failure:
            print(self.failure,flush=True)
        return 0 if successful or state == 'sample' else 2


def export_workbook(path, headers, rows, metadata, issues, checks, excluded=None):
    if metadata.get('brand') == 'garden_trading':
        from .garden_availability import normalize_availability
        rows = [normalize_availability(row) for row in rows]
    headers, rows = with_friday_column(headers, rows)
    if metadata.get('brand') == 'dutch_imports':
        from .dutch_availability import normalize_availability
        if 'Next Available' not in headers:
            headers.insert(headers.index('Restock Date')+1,'Next Available')
        rows=[normalize_availability(row) for row in rows]
    wb = Workbook()
    ws = wb.active
    ws.title = 'Products'
    all_headers = headers + ['Source', 'Retrieved UTC', 'Data Notes']
    ws.append(all_headers)
    for row in rows:
        ws.append([clean_excel(row.get(k,'')) for k in all_headers])
        if 'Next Available' in all_headers:
            cell=ws.cell(ws.max_row,all_headers.index('Next Available')+1)
            if cell.value:cell.number_format='dd/mm/yyyy'
        if metadata.get('brand') == 'garden_trading' and 'Expected Back Date' in all_headers:
            cell=ws.cell(ws.max_row,all_headers.index('Expected Back Date')+1)
            if cell.value and not isinstance(cell.value,str):cell.number_format='dd-mm-yyyy'
    for title, items in [('Run Info', [{'Field':k,'Value':str(v)} for k,v in metadata.items()]),
                         ('Review Issues',issues),('Website Checks',checks)]:
        sheet = wb.create_sheet(title)
        if items:
            keys = list(items[0])
            sheet.append(keys)
            for item in items:
                sheet.append([clean_excel(item.get(k,'')) for k in keys])
        else:
            sheet.append(['No entries'])
    if excluded is not None:
        sheet=wb.create_sheet('Excluded Products')
        keys=['SKU','Min Qty','Reason']
        sheet.append(keys)
        for item in excluded:
            sheet.append([clean_excel(item.get(k,'')) for k in keys])
    for sheet in wb:
        sheet.freeze_panes = 'A2'
        sheet.auto_filter.ref = sheet.dimensions
        for cell in sheet[1]:
            cell.font = Font(bold=True,color='FFFFFF')
            cell.fill = PatternFill('solid',fgColor='203C52')
        for column in sheet.columns:
            letter = column[0].column_letter
            sheet.column_dimensions[letter].width = min(65,max(14,max(len(str(c.value or '')) for c in column[:50])+2))
        # Supplier text is data, never an Excel formula (including +100 stock thresholds).
        for row in sheet.iter_rows(min_row=2):
            for cell in row:
                if isinstance(cell.value,str):
                    cell.data_type = 's'
    temp = Path(path).with_suffix('.writing.xlsx')
    wb.save(temp)
    temp.replace(path)


def export_csv(path, headers, rows):
    """Save collected supplier values verbatim when workbook validation fails."""
    columns = list(headers) + ['Source', 'Retrieved UTC', 'Data Notes']
    temp = Path(path).with_suffix('.writing.csv')
    with temp.open('w', encoding='utf-8-sig', newline='') as stream:
        writer = csv.writer(stream)
        writer.writerow(columns)
        for row in rows:
            writer.writerow([clean_excel(row.get(key, '')) for key in columns])
    temp.replace(path)


def annotate(row, source):
    row['Source'],row['Retrieved UTC'] = source,RETRIEVED.get() or utcnow()
    row['_resumed'] = FROM_CACHE.get()
    return row


def clean_excel(value):
    # XML 1.0 does not permit these control characters in worksheet cells.
    return re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f]', '', value) if isinstance(value, str) else value


def unique_page(rows, seen, key='SKU'):
    ids = [str(r.get(key,'')) for r in rows]
    require(all(ids) and len(ids)==len(set(ids)), 'Blank or duplicate product identities in a catalogue page.')
    require(not seen.intersection(ids), 'Catalogue pagination repeated products; refusing a falsely complete export.')
    seen.update(ids)


def sample_indices(length):
    return sorted({0,length//2,length-1}) if length else []
