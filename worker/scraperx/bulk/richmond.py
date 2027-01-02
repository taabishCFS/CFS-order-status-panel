"""Richmond product-details feed; unsupported fields remain blank."""
import re
from datetime import date
from urllib.parse import quote
from .core import annotate, require, unique_page, load_credentials

BASE='https://www.richmondinteriors.nl/'
SOURCE=BASE+'api/v1/products/details/'
HEADERS=['Category','SKU','Product Title','Available Qty',
         'Stock Status','Next Available Date','Next Available']


def value(item,key):
    raw=item.get(key)
    return str(raw).strip() if raw is not None else ''


def parse_product(item):
    require(isinstance(item,dict),'Richmond returned an invalid product record.')
    sku=value(item,'itemCode')
    title=value(item,'description3') or value(item,'description')
    require(sku and title,'Richmond product SKU or title is missing.')
    flag=value(item,'StockIndicator')
    require(flag in ('0','1'),f'Richmond {sku}: stock indicator is unrecognised.')
    displayed=value(item,'onlineAvailabilityText')
    stock=value(item,'lastAvailableStock')
    quantity=displayed if re.fullmatch(r'(?:[<>]\s*)?\d+',displayed) else stock if re.fullmatch(r'(?:[<>]\s*)?\d+',stock) else ''
    if flag=='0':
        require(quantity in ('','0') and stock in ('','0'),f'Richmond {sku}: quantity conflicts with stock indicator.')
    else:
        require(quantity!='0' and stock!='0',f'Richmond {sku}: quantity conflicts with stock indicator.')
    week=value(item,'Available from Week')
    week_label=''
    if week and week!='-':
        match=re.fullmatch(r'(\d{4})-W?(\d{1,2})',week)
        require(match is not None,f'Richmond {sku}: availability week is unrecognised.')
        try:date.fromisocalendar(int(match[1]),int(match[2]),1)
        except ValueError:require(False,f'Richmond {sku}: availability week is invalid.')
        week_label=week
    notes=['Prices, incoming quantity and product-page URL are not supplied by this feed.',
           'Next Available Date contains the supplier availability week, not an exact calendar date.',
           f'Supplier stock: {stock}; online availability: {displayed}. Quantity ranges are preserved.']
    return {'Category':value(item,'productTypeEn') or value(item,'Product type'),
            'SKU':sku,'Product Title':title,
            'Available Qty':quantity,'Stock Status':'In Stock' if flag=='1' else 'Out of Stock',
            'Next Available Date':week_label,
            'Data Notes':' '.join(notes)}


def scrape(run):
    credentials=load_credentials('richmond_interiors')
    account=str(credentials.get('username','')).strip()
    token=str(credentials.get('password','')).strip()
    require(account.isdigit() and re.fullmatch(r'[A-Za-z0-9_-]{16,128}',token),
            'Save the Richmond API account ID and API token in Credentials before starting.')
    run.scope='Richmond product-details API; supplier product types, English titles, stock and availability weeks. Prices, incoming quantity and product URLs unavailable.'
    run.client.authenticated=True
    response=run.client.get(SOURCE+quote(account,safe='')+'/'+quote(token,safe=''))
    products=response.json()
    require(isinstance(products,list) and products,'Richmond returned an empty or incompatible catalogue.')
    seen=set()
    for item in products:
        row=annotate(parse_product(item),SOURCE)
        unique_page([row],seen)
        run.rows.append(row)
        if run.sample and len(run.rows)>=run.sample:break
    run.discovery.update(expected_products=len(products),exported_products=len(run.rows),price_source='Not supplied')
    run.issue('','Next Available Date','Supplier week text is preserved; Next Available is its ISO-week Friday derived for planning.')
    require(run.sample or len(run.rows)==len(products),'Richmond product count mismatch.')
    run.checkpoint()
    print(f'Richmond: {len(run.rows)}/{len(products)} API products collected.',flush=True)
    run.complete=True
