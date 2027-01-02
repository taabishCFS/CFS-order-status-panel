import json
from urllib.parse import quote

from .core import annotate, require, soup, text, unique_page, sample_indices, present

HEADERS = ['SKU','Title','Category','Subcategory','Price (EUR)','Stock Status','Qty',
           'Next Delivery Date','Next Delivery Qty','Min Order Qty','Tariff Number','HN Color Code','Colour','URL']


def display_qty(value):
    if not present(value):
        return ''
    number = float(value)
    require(number>=0 and number.is_integer(),'Invalid stock quantity returned by House Nordic.')
    return '+100' if number>=100 else str(int(number))


def parse_item(item):
    sku = str(item.get('Number') or '')
    price = str(item.get('PriceWithCurrencyFormatted') or '')
    require(sku and item.get('Title') and price.endswith(' EUR'),
            f'House Nordic {sku}: missing identity or displayed currency differs from EUR.')
    qty = display_qty(item.get('AvailableQty'))
    require(qty!='',f'{sku}: website stock field is missing.')
    incoming = display_qty(item.get('ProjectedAvailableQty'))
    incoming_present = incoming not in ('','0')
    # These are the exact display fields used by the site's Vue templates.
    row = {'SKU':sku,'Title':item['Title'],'Category':'','Subcategory':'','Price (EUR)':price,
           'Stock Status':'Out of stock' if qty=='0' else 'In stock','Qty':qty,
           'Next Delivery Date':item.get('ProjectedAvailableDate') or '' if incoming_present else '',
           'Next Delivery Qty':incoming if incoming_present else '',
           'Min Order Qty':str(item.get('Colli') or ''),
           'Tariff Number':item.get('HSkode') or '', 'HN Color Code':item.get('HNFarvekode') or '',
           'Colour':item.get('Farve') or '', 'URL':'https://b2b.housenordic.dk/en/item/'+quote(sku,safe=''),
           'Data Notes':'Stock threshold +100 is preserved; blank specifications were not supplied by the website.'}
    require(row['Min Order Qty'],f'{sku}: minimum order quantity missing.')
    return row


def scrape(run):
    run.scope = 'House Nordic all-products catalogue (not the differently scoped stock CSV).'
    c = run.client
    c.login()
    seen, total, originals = set(), None, {}
    for page in range(1,1001):
        url = f'https://b2b.housenordic.dk/en/itemgroup/all-products/items?page={page}'
        data = c.post(url,json={'per_page':100}).json()
        require(data.get('success') and isinstance(data.get('data'),list),'House Nordic catalogue response changed.')
        pagination = data['pagination']
        if total is None:
            total=int(pagination['total'])
        require(total==int(pagination['total']),'House Nordic catalogue changed size during this run; retry.')
        rows=[annotate(parse_item(item),url) for item in data['data']]
        unique_page(rows,seen)
        require(rows or not pagination['has_more_pages'],'Unexpected empty House Nordic page.')
        originals.update({str(item['Number']):item for item in data['data']})
        run.rows.extend(rows)
        print(f'House Nordic: {len(run.rows)}/{total} products.',flush=True)
        run.checkpoint()
        if run.sample and len(run.rows)>=run.sample:
            run.rows=run.rows[:run.sample]
            break
        if not pagination['has_more_pages']:
            require(len(seen)==total,'House Nordic final product count mismatch.')
            break
    else:
        require(False,'House Nordic page limit reached.')
    run.discovery['expected_catalogue_products']=total
    # Fetch the same product model used to render real detail pages, independently of listings.
    for i in sample_indices(len(run.rows)):
        row=run.rows[i]
        doc=soup(c.get(row['URL']).text)
        node=doc.find('item-component')
        require(node is not None,f'{row["SKU"]}: detail-page product model missing.')
        detail=parse_item(json.loads(node[':prop-item']))
        fields=['SKU','Title','Price (EUR)','Qty','Next Delivery Date','Next Delivery Qty','Min Order Qty','Tariff Number','HN Color Code','Colour']
        mismatches=[k for k in fields if str(row.get(k,''))!=str(detail.get(k,''))]
        require(not mismatches,f'{row["SKU"]}: listing/detail mismatch in {", ".join(mismatches)}. Export needs review.')
        run.check(row['SKU'],fields)
    # Category memberships are derived by the authenticated category endpoint, not guessed from blank raw fields.
    # Preserve missing metadata visibly until category memberships are actually fetched.
    run.issue('', 'Category/Subcategory','All-products API has no reliable category membership; these fields are blank in this version.')
    for row in run.rows:
        row['Data Notes'] += ' Category membership not returned by the all-products API.'
    run.complete=True
