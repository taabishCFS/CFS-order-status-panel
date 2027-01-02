import base64
import html
import json
import re
import time
from decimal import Decimal, InvalidOperation
from urllib.parse import urlparse

import requests

import soupsieve

from .core import annotate, require, soup, text, sample_indices, present, AccuracyError, same_host, discontinued_limit
from .live import product_batches, ProductRedirected

HEADERS=['Product Title','SKU','Unit Price','SRP','Currency','Stock Status','In Stock Qty',
         'Expected Back Date','Incoming Qty','Min Qty','Category','Product URL']


def amount(value):
    found=re.search(r'-?\d[\d,.]*',str(value).replace(' ',''))
    require(found is not None,'Missing price amount.')
    raw=found[0]
    if ',' in raw and '.' in raw:
        raw=raw.replace(',','') if raw.rfind('.')>raw.rfind(',') else raw.replace('.','').replace(',','.')
    elif ',' in raw:
        raw=raw.replace(',','.') if len(raw.rsplit(',',1)[-1])==2 else raw.replace(',','')
    try:
        return Decimal(raw)
    except InvalidOperation:
        raise AccuracyError('Invalid price amount.') from None


def money(value,currency):
    require(present(value),'Price is missing from search response.')
    symbol={'GBP':'£','EUR':'€','USD':'$'}.get(currency)
    require(symbol,'Unrecognized catalogue currency.')
    return f'{symbol}{amount(value):,.2f}'


def parse_record(record):
    require(record.get('sku') and record.get('name'),'Search record is missing SKU or title.')
    # Search is discovery only. Never copy its prices, stock, quantities or dates.
    row={'SKU':str(record['sku']), 'Product URL':record.get('url') or ''}
    require(row['Product URL'],'Product URL is missing.')
    same_host(row['Product URL'],'https://www.gardentradingwholesale.com/')
    return row


def product_quantity(doc, sku, displayed=''):
    """Read only this product's embedded stock snapshot; never execute page JS."""
    snapshots=[]
    for script in doc.select('script'):
        source=script.string or script.get_text()
        for match in re.finditer(r'(?:var\s+BCData|window\.BCData|(?<![\w.])BCData)\s*=\s*',source):
            try:
                data,_=json.JSONDecoder().raw_decode(source[match.end():].lstrip())
            except (ValueError,TypeError):
                continue
            attrs=data.get('product_attributes') if isinstance(data,dict) else None
            if isinstance(attrs,dict):snapshots.append(attrs)
    if not snapshots:return displayed,''
    if any(str(a.get('sku','')).strip()!=str(sku).strip() for a in snapshots):
        return '', 'Quantity not verified: embedded stock SKU does not match the product SKU.'
    values=[]
    def count(value):
        if type(value) is int and value>=0:return value
        if isinstance(value,str) and re.fullmatch(r'\d+',value.strip()):return int(value)
        return None
    for attrs in snapshots:
        sell=attrs.get('available_to_sell');stock=attrs.get('stock')
        if any(v is not None and count(v) is None for v in (sell,stock)):
            return '', 'Quantity not verified: supplier stock value is invalid.'
        if sell is not None and stock is not None and count(sell)!=count(stock):
            return '', 'Quantity not verified: available_to_sell and stock disagree.'
        selected=count(sell if sell is not None else stock)
        if selected is not None:values.append(selected)
    if not values:return displayed,''
    if len(set(values))!=1 or (displayed!='' and count(displayed)!=values[0]):
        return '', 'Quantity not verified: supplier quantity fields disagree.'
    return values[0],''


class ProductScope:
    """The main product's own elements when its section is cut short by broken HTML.

    A stray closing tag (e.g. SET-035) ends .productView early in Python's parser, so
    the title, price and stock follow it. Read on from the section's start, stopping
    before any related-product card or another product view."""
    STOP = {'card', 'productCarousel', 'productView'}

    def __init__(self, region):
        self.region = region
        self.tags = []
        for node in region.next_elements:
            if getattr(node, 'name', None) is None:
                continue
            classes = set(node.get('class') or [])
            if node is not region and classes & self.STOP:
                break
            self.tags.append(node)

    def get(self, key, default=None):
        return self.region.get(key, default)

    def select(self, selector):
        return [t for t in self.tags if soupsieve.match(selector, t)]

    def select_one(self, selector):
        return next((t for t in self.tags if soupsieve.match(selector, t)), None)


def parse_detail(doc):
    region=doc.select_one('.productView')
    require(region is not None,'Garden Trading response did not contain a product page.')
    required=('dd[data-product-sku]','.productView-title','.stock-status')
    if not all(region.select_one(s) for s in required) or not (
            region.select_one('[data-product-price-with-tax]') or region.select_one('[data-product-price-without-tax]')):
        region=ProductScope(region)
        shown=text(region.select_one('dd[data-product-sku]'))
        require(not shown or not region.get('data-product-sku') or shown==region.get('data-product-sku'),
                'Garden Trading product page SKU does not match its product section.')
    row={'SKU':text(region.select_one('dd[data-product-sku]')),
         'Unit Price':text(region.select_one('[data-product-price-with-tax]')) or text(region.select_one('[data-product-price-without-tax]')),
         'SRP':text(region.select_one('[data-product-rrp-with-tax]')) or text(region.select_one('[data-product-rrp-without-tax]'))}
    label=next((n for n in region.select('dt') if text(n).lower().strip(':')=='pack size'),None)
    row['Min Qty']=text(label.find_next_sibling('dd')) if label else ''
    row['Stock Status']=text(region.select_one('.stock-status'))
    row['Product Title']=text(region.select_one('.productView-title'))
    row['Currency']=region.get('data-active-currency-code') or {'£':'GBP','€':'EUR','$':'USD'}.get(row['Unit Price'][:1],'')
    row['Category']=region.get('data-product-category','')
    row['In Stock Qty']=''
    row['Incoming Qty']=''
    row['Expected Back Date']=''
    # Prices and delivery labels come from the displayed product page.
    for node in region.select('dt'):
        label=text(node).lower().strip(': ')
        value=text(node.find_next_sibling('dd'))
        if label in ('back in stock date','expected back date','next available date'):
            row['Expected Back Date']=value
        elif label in ('stock quantity','in stock quantity','stock level') and value.isdigit():
            row['In Stock Qty']=value
        elif label=='incoming quantity' and value.isdigit():
            row['Incoming Qty']=value
    row['In Stock Qty'],quantity_warning=product_quantity(doc,row['SKU'],row['In Stock Qty'])
    row['Data Notes']='Product-page snapshot. Quantity uses SKU-verified embedded available_to_sell, falling back to stock when absent; conflicting quantities are blank. Missing delivery dates and incoming quantities are blank.'
    if quantity_warning:
        row['Data Notes']+=' '+quantity_warning
        row['_quantity_warning']=quantity_warning
    missing=[name for name,key in [('SKU','SKU'),('title','Product Title'),('price','Unit Price'),('availability','Stock Status')] if not row[key]]
    require(not missing,f'Garden Trading live product {", ".join(missing)} missing.')
    return row


def scrape(run):
    run.scope='Garden Trading search used only for discovery; every exported value comes from the live wholesale product page.'
    c=run.client
    c.login()
    page=c.get('https://www.gardentradingwholesale.com/furniture/').text
    endpoint=re.search(r"search:\s*'(https://[^']+ksearchnet[^']+)'",page)
    key=re.search(r'apiKey:\s*[\"\x27](klevu-\d+)',page)
    require(endpoint and key,'Wholesale search configuration changed.')
    require(urlparse(endpoint[1]).hostname.endswith('.ksearchnet.com'),'Unexpected search host.')
    # Search pagination must be one snapshot: never mix saved pages with
    # newly fetched pages after the supplier's ordering has changed.
    reuse_discovery=True
    cache=getattr(c,'cache',{})
    if getattr(c,'cache_resume',False) and 'garden-search-0' in cache:
        first=json.loads(base64.b64decode(cache['garden-search-0']['body']))['queryResults'][0]
        count=int(first['meta']['totalResultsFound'])
        reuse_discovery=all(f'garden-search-{n}' in cache for n in range(0,count,100))
        if not reuse_discovery:
            print('Garden Trading: refreshing the incomplete discovery list; verified product responses retained.',flush=True)
    seen,total=set(),None
    entries=[]
    with requests.Session() as public:
        # Separate session: no account credentials, CSRF tokens or supplier cookies sent to search provider.
        for offset in range(0,100000,100):
            payload={'context':{'apiKeys':[key[1]]},'recordQueries':[{'id':'productList','typeOfRequest':'SEARCH',
                'settings':{'query':{'term':'*'},'typeOfRecords':['KLEVU_PRODUCT'],'offset':offset,'limit':100}}]}
            cache_key=f'garden-search-{offset}'
            response=c.cached_response(cache_key) if reuse_discovery else None
            reused=response is not None
            for attempt in range(0 if reused else 3):
                c.requests+=1
                try:
                    response=public.post(endpoint[1],json=payload,timeout=(15,45))
                except requests.RequestException:
                    if attempt==2: raise AccuracyError('Wholesale search request failed.') from None
                    time.sleep(2*(attempt+1))
                    continue
                if response.status_code==200: break
                if response.status_code not in (429,500,502,503,504): break
                time.sleep(3*(attempt+1))
            require(response is not None and response.status_code==200,'Wholesale search unavailable; export stopped.')
            if not reused:c.remember_response(cache_key,response)
            data=response.json()['queryResults'][0]
            expected=int(data['meta']['totalResultsFound'])
            if total is None: total=expected
            require(total==expected,'Search catalogue changed size during retrieval; retry.')
            records=data['records']
            require(records or offset>=total,'Premature empty search page.')
            for rec in records:
                row=parse_record(rec)
                require(row['SKU'] not in seen,'Search pagination returned duplicate SKU.')
                seen.add(row['SKU'])
                entries.append(row)
            print(f'Garden Trading discovery: {len(entries)}/{total} products.',flush=True)
            if run.sample and len(entries)>=run.sample:
                entries=entries[:run.sample]
                break
            if len(seen)>=total:
                require(len(seen)==total,'Search total mismatch.')
                break
        else:
            require(False,'Search page limit exceeded.')
    run.discovery['expected_products']=total
    failed=[]
    discontinued=[]
    limit=discontinued_limit(len(entries))
    slow=False

    def redirected(entry,error):
        discontinued.append(entry['SKU'])
        require(len(discontinued)<=limit,
                f'Garden Trading: more than {limit} product pages redirect elsewhere in one run; '
                'the supplier website may be faulty, so this export needs review.')
        run.issue(entry['SKU'],'Website availability',
                  f'Discontinued: listed in supplier search, but its product page redirects elsewhere ({error}). Excluded from this export.')
        print(f"Garden Trading: {entry['SKU']} is discontinued (page redirects); excluded.",flush=True)
    consecutive_failed_batches=0

    def accept(entry,row):
        row['Product URL']=entry['Product URL']
        warning=row.pop('_quantity_warning','')
        if warning:run.issue(row['SKU'],'In Stock Qty',warning,severity='warning')
        run.rows.append(row)
        run.check(row['SKU'],['SKU','Unit Price','Stock Status','Expected Back Date'],'verified product page')

    # Continue catalogue traversal even when a group of product URLs fails.
    # Switch to a refreshed, paced session instead of abandoning the remaining catalogue.
    for offset in range(0,len(entries),3):
        group=entries[offset:offset+3]
        if slow:time.sleep(2)
        batches=product_batches(c,group,parse_detail,workers=1 if slow else 3,max_attempts=3)
        try:
            batch=next(batches)
            if slow:
                batch+=list(item for tail in batches for item in tail)
            errors=0
            for entry,row,error in batch:
                if isinstance(error,ProductRedirected):
                    redirected(entry,error)
                elif error:
                    errors+=1
                    failed.append((entry,error))
                    print(f"Garden Trading: queued SKU {entry['SKU']} for recovery: {error}",flush=True)
                else:accept(entry,row)
            consecutive_failed_batches=consecutive_failed_batches+1 if errors==len(group) else 0
        finally:batches.close()
        expired=any(error and 'session expired' in str(error).lower() for _,_,error in batch)
        if (consecutive_failed_batches>=2 or expired) and not slow:
            print('Garden Trading: website stopped returning product pages; pausing 30 s, signing in again and continuing more slowly.',flush=True)
            time.sleep(30)
            c.login()
            slow=True
            consecutive_failed_batches=0
        elif slow and (expired or consecutive_failed_batches>=2):
            print('Garden Trading: session dropped again; pausing 60 s and signing in again.',flush=True)
            time.sleep(60)
            c.login()
            consecutive_failed_batches=0
        if errors or len(run.rows)%30==0 or offset+3>=len(entries):
            run.checkpoint()
            print(f'Garden Trading live pages: {len(run.rows)}/{len(entries)}.',flush=True)

    unresolved=[]
    if failed:
        print(f'Garden Trading: recovery pass for {len(failed)} products with a fresh login.',flush=True)
        c.login()
        for entry,previous_error in failed:
            time.sleep(2)
            batches=product_batches(c,[entry],parse_detail,workers=1,max_attempts=3)
            try:
                _,row,error=next(batches)[0]
                if error and 'session expired' in str(error).lower():
                    batches.close()
                    print('Garden Trading: session dropped during recovery; signing in again.',flush=True)
                    time.sleep(10)
                    c.login()
                    batches=product_batches(c,[entry],parse_detail,workers=1,max_attempts=3)
                    _,row,error=next(batches)[0]
                if isinstance(error,ProductRedirected):
                    redirected(entry,error)
                elif error:
                    unresolved.append(entry['SKU'])
                    run.issue(entry['SKU'],'Product page',f"Recovery failed: {error}. Requested URL: {entry['Product URL']}",severity='error')
                    print(f"Garden Trading: recovery could not verify {entry['SKU']}: {error}",flush=True)
                else:
                    accept(entry,row)
                    print(f"Garden Trading: recovered {entry['SKU']}.",flush=True)
            finally:batches.close()
            run.checkpoint()
    if unresolved:
        raise AccuracyError(f'Garden Trading: {len(unresolved)} product pages could not be verified after recovery. Every discovered product was attempted; see Review Issues. Verified products were saved as a partial workbook.')
    run.discovery['discontinued_redirected']=len(discontinued)
    require(len(run.rows)+len(discontinued)==len(entries),'Garden Trading live product count mismatch.')
    run.complete=True
