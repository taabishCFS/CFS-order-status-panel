import re
from urllib.parse import urlencode, urlparse, parse_qsl, urlunparse

from .core import annotate, require, soup, text, sample_indices, AccuracyError

PARENT_CATEGORIES = {'Cabinets (other)':'cabinets','Tables':'tables','Seating Furniture':'seating-furniture',
                     'Garden Furniture':'garden-furniture','Accessories':'accessories'}
UNCATEGORISED = 'Uncategorised'

HEADERS = ['Category','Title','SKU','Stock Status','Qty','Price','Suggested Retail Price','URL']


def parse_tiles(doc, category, url):
    rows = []
    for tile in doc.select('main a.group'):
        sku = re.search(r'\bSKU:\s*([\w/-]+)', text(tile))
        if not sku:
            continue
        title = text(tile.select_one('h3'))
        price = text(tile.select_one('.tempInkoopPrice .font-semibold'))
        srp = re.search(r'[€£$]\s*[\d.,]+', text(tile.select_one('.tempAdviesVerkoopPrice')))
        stock = next((text(n) for n in tile.select('span') if re.search(r'\bstock\b|voorraad',text(n),re.I)), '')
        require(title, f'Incomplete authenticated listing for SKU {sku[1]}.')
        qty = re.match(r'^(\d+)\s+in stock\b',stock,re.I)
        row = {'Category':category,'Title':title,'SKU':sku[1],'Stock Status':stock,
               'Qty':qty[1] if qty else '', 'Price':price,'Suggested Retail Price':srp[0] if srp else '',
               'URL':tile['href'],'Data Notes':'' if qty else 'Exact quantity not displayed; availability wording preserved.'}
        rows.append(annotate(row,url))
    return rows


def scrape(run):
    from scrapers.living_furn import CATEGORIES
    run.scope = 'All configured Living Furn categories; all listed SKUs; category memberships retained.'
    client = run.client
    client.login()
    by_sku = {}
    stock_conflicts = set()
    base = 'https://www.livingfurn.nl/en/categories'
    # Subcategories first; then parent pages and the all-categories page catch products
    # the supplier has not filed in any subcategory. Those only add SKUs not already seen.
    sources = [(c,u,False) for c,u in CATEGORIES.items()]
    sources += [(c,f'{base}/{slug}',True) for c,slug in PARENT_CATEGORIES.items()]
    sources.append((UNCATEGORISED,base,True))
    catalogue_skus = None
    sampled = False
    for category,url,fallback in sources:
        query = dict(parse_qsl(urlparse(url).query))
        query['product_list_limit'] = 'all'
        current = urlunparse(urlparse(url)._replace(query=urlencode(query)))
        response = client.get(current)
        require(urlparse(response.url).path.rstrip('/') == urlparse(url).path.rstrip('/'),
                f'{category}: supplier redirected to a different category.')
        doc = soup(response.text)
        rows = parse_tiles(doc,category,response.url)
        if not rows:
            require(any(w in text(doc.select_one('main')).lower() for w in
                        ("can't find products",'no products','no items')), f'{category}: no products and no explicit empty-category message.')
        # Show All must actually be selected; a server-side cap must not silently truncate.
        if rows:
            require(any(o.get('value')=='all' and o.has_attr('selected') for o in doc.select('option')),
                    f'{category}: Show All was not honored.')
            require(not doc.select('a.next'),f'{category}: unexpected next page in Show All response.')
        added = 0
        for row in rows:
            old = by_sku.get(row['SKU'])
            if old:
                for field in ('Title','Price','Suggested Retail Price'):
                    require(old[field]==row[field],f'{row["SKU"]}: conflicting {field} across categories; retry for a consistent snapshot.')
                if old['Stock Status'] != row['Stock Status']:
                    stock_conflicts.add(row['SKU'])
                if not fallback:
                    old['Category'] = '; '.join(dict.fromkeys(old['Category'].split('; ')+[category]))
            else:
                by_sku[row['SKU']] = row
                added += 1
        if url == base:
            catalogue_skus = {r['SKU'] for r in rows}
        run.rows = list(by_sku.values())
        run.discovery[category] = added if fallback else len(rows)
        if fallback:
            print(f'{category}: {len(rows)} listed, {added} not in any subcategory; {len(run.rows)} unique SKUs.',flush=True)
        else:
            print(f'{category}: {len(rows)} products; {len(run.rows)} unique SKUs.',flush=True)
        run.checkpoint()
        if run.sample and len(run.rows)>=run.sample:
            run.rows = run.rows[:run.sample]
            sampled = True
            break
    require(run.rows,'No products returned.')
    if not sampled:
        require(catalogue_skus,'All-categories page returned no products.')
        require(set(by_sku)==catalogue_skus,
                f'Unique SKUs ({len(by_sku)}) differ from the all-categories total ({len(catalogue_skus)}); export stopped.')
    # Missing listing availability must be checked on the main product, never inferred.
    checks=set(sample_indices(len(run.rows))) | {i for i,r in enumerate(run.rows) if r['SKU'] in stock_conflicts or any(not r[k] for k in ('Stock Status','Price','Suggested Retail Price'))}
    for index in sorted(checks):
        row = run.rows[index]
        check = soup(client.get(row['URL']).text)
        heading = text(check.select_one('h1'))
        require(heading and row['Title'].casefold() in heading.casefold(),f'{row["SKU"]}: product-page identity mismatch.')
        # Do not use recommendation-carousel prices to validate the main product.
        region = check.select_one('h1').parent.parent
        if region:
            detail_sku = re.search(r'\bSKU:\s*([\w/-]+)',text(region))
            require(detail_sku and detail_sku[1]==row['SKU'],f'{row["SKU"]}: product-page SKU mismatch.')
            for field,selector in [('Price','.tempInkoopPrice'),('Suggested Retail Price','.tempAdviesVerkoopPrice')]:
                match=re.search(r'[€£$]\s*[\d.,]+',text(region.select_one(selector)))
                value=match[0] if match else ''
                if row[field]:
                    require(value==row[field],f'{row["SKU"]}: listing/detail {field} mismatch.')
                else:
                    row[field]=value
                    if not value:
                        run.issue(row['SKU'],field,'Not displayed on listing or product page; left blank.')
            run.check(row['SKU'],['Title','Price'])
            if not row['Stock Status'] or row['SKU'] in stock_conflicts:
                stock=next((text(n) for n in region.select('span') if re.search(r'\bstock\b|voorraad',text(n),re.I)), '')
                row['Stock Status']=stock
                qty=re.match(r'^(\d+)\s+in stock\b',stock,re.I)
                row['Qty']=qty[1] if qty else ''
                row['Data Notes']='Availability checked on product page.' if stock else 'Availability not displayed on listing or product page.'
                annotate(row,row['URL'])
                run.check(row['SKU'],['SKU','Stock Status','Qty'],'product page used to resolve differing category availability' if row['SKU'] in stock_conflicts else 'availability retrieved from product page')
                if row['SKU'] in stock_conflicts:
                    row['Data Notes']+=' Category availability differed; product-page value used.'
                if not stock:
                    run.issue(row['SKU'],'Stock Status',row['Data Notes'])
        else:
            run.check(row['SKU'],['Title'],'identity matched; prices sourced directly from authenticated listing')
    run.complete = True
