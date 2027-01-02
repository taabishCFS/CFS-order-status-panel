"""Public WooCommerce Store API export of purchasable products only."""
import html
import re
from decimal import Decimal

from .core import require, soup, text, annotate, same_host, present, unique_page

API='https://librainteriors.com/wp-json/wc/store/v1/products'
HEADERS=['Product Title','SKU','Min Qty','Price','Stock Status','In Stock Qty',
         'Expected Back Date','Product URL','Currency','API Product ID']


def api_price(prices, value):
    if not present(value):
        return ''
    raw=str(value)
    scale=prices.get('currency_minor_unit')
    require(raw.isdigit() and isinstance(scale,int) and not isinstance(scale,bool) and 0<=scale<=6,
            'Libra API price or currency scale is invalid; export stopped.')
    number=Decimal(raw)/(Decimal(10)**scale)
    prefix=html.unescape(prices.get('currency_prefix') or prices.get('currency_symbol') or '')
    suffix=html.unescape(prices.get('currency_suffix') or '')
    require(prices.get('currency_code'),'Libra API price currency is missing.')
    return f'{prefix}{number:,.{scale}f}{suffix}' if prefix or suffix else f'{number:,.{scale}f} {prices["currency_code"]}'


def parse_product(product):
    identity=product.get('id')
    name=text(soup(str(product.get('name') or '')))
    require(isinstance(identity,int) and identity>0 and name and product.get('permalink'),
            'Libra API product identity, title or URL is missing.')
    url=same_host(product['permalink'],API)
    prices=product.get('prices') or {}
    price=api_price(prices,prices.get('price'))
    price_range=prices.get('price_range')
    if price_range:
        low=api_price(prices,price_range.get('min_amount'))
        high=api_price(prices,price_range.get('max_amount'))
        price=f'{low} – {high}' if low and high and low!=high else low or high or price
    availability=product.get('stock_availability') or {}
    status=text(soup(str(availability.get('text') or '')))
    if not status:
        if product.get('is_on_backorder') is True:
            status='On backorder'
        elif product.get('is_in_stock') is True:
            status='In stock'
        elif product.get('is_in_stock') is False:
            status='Out of stock'
    count=re.search(r'\b(\d[\d,]*)\s+(?:in stock|available)\b',status,re.I)
    quantity=count[1].replace(',','') if count else ''
    # Do not use add_to_cart.maximum: it can be a cap such as 9999, not inventory.
    remaining=product.get('low_stock_remaining')
    if quantity=='' and isinstance(remaining,int) and not isinstance(remaining,bool) and remaining>=0:
        quantity=str(remaining)
    minimum=(product.get('add_to_cart') or {}).get('minimum')
    minimum=str(minimum) if isinstance(minimum,int) and not isinstance(minimum,bool) and minimum>0 else ''
    notes=['Public API price and order minimum; no trade-login substitution. Restock date not provided by this API.']
    if not quantity:
        notes.append('Exact stock quantity not provided; left blank.')
    if not minimum:
        notes.append('Minimum order quantity not provided; left blank.')
    return {'Product Title':name,'SKU':str(product.get('sku') or ''),'Min Qty':minimum,'Price':price,
            'Stock Status':status,'In Stock Qty':quantity,'Expected Back Date':'','Product URL':url,
            'Currency':prices.get('currency_code') or '', 'API Product ID':str(identity),'Data Notes':' '.join(notes)}


def scrape(run):
    run.scope='Public Libra Store API products with is_purchasable=true only. Non-purchasable products excluded. Prices are API prices; no authenticated trade-price claim.'
    c=run.client
    # Public reads only: no credentials, login or product-page enrichment required.
    seen=set()
    excluded=0
    total=pages=None
    for page in range(1,1001):
        response=c.get(API,params={'per_page':100,'page':page,'orderby':'id','order':'asc'})
        products=response.json()
        require(isinstance(products,list),'Libra API returned an unexpected response instead of products.')
        count=response.headers.get('X-WP-Total','')
        page_count=response.headers.get('X-WP-TotalPages','')
        require(count.isdigit() and page_count.isdigit(),'Libra API pagination totals are missing.')
        if total is None:
            total,pages=int(count),int(page_count)
            require(total>0 and 0<pages<=1000,'Libra API catalogue is empty or exceeds the supported page limit.')
        require(total==int(count) and pages==int(page_count),'Libra API catalogue changed size during retrieval; retry this run.')
        require(products,'Libra API returned an empty page before the catalogue was complete.')
        require(all(isinstance(p,dict) and isinstance(p.get('id'),int) and not isinstance(p['id'],bool) and p['id']>0 for p in products),
                'Libra API product ID is missing or invalid.')
        unique_page([{'API Product ID':str(p['id'])} for p in products],seen,key='API Product ID')
        require(all(type(p.get('is_purchasable')) is bool for p in products),
                'Libra API purchasability flag is missing or invalid; export stopped rather than include unavailable products.')
        excluded+=sum(p['is_purchasable'] is False for p in products)
        rows=[annotate(parse_product(p),response.url) for p in products if p['is_purchasable'] is True]
        run.rows.extend(rows)
        print(f'Libra API: {len(seen)}/{total} scanned; {len(run.rows)} purchasable; {excluded} non-purchasable excluded (page {page}/{pages}).',flush=True)
        run.discovery.update(expected_products=total,expected_pages=pages,fetched_products=len(seen),
                             excluded_not_purchasable=excluded,exported_products=len(run.rows))
        run.checkpoint()
        if run.sample and len(run.rows)>=run.sample:
            run.rows=run.rows[:run.sample]
            break
        if page==pages:
            require(len(seen)==total and len(run.rows)+excluded==total,'Libra API product count does not match its reported total.')
            break
    else:
        require(False,'Libra API page limit reached.')
    run.issue('','Expected Back Date','The public Store API does not supply restock dates; this column is blank.')
    for field in ('SKU','Price','Stock Status','In Stock Qty','Min Qty'):
        missing=sum(not r[field] for r in run.rows)
        if missing:
            run.issue('',field,f'{missing} product(s) lack this API field; values left blank. See product Data Notes and API Product ID.')
    run.discovery['price_source']='Public API (user-approved); only is_purchasable=true products included'
    run.complete=True
