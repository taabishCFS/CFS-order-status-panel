"""Authenticated Dutch Imports listing export; no stale sitemap or browser waits."""
import re
import json
from pathlib import Path
from urllib.parse import urljoin, urlparse
from .core import annotate, require, soup, text, same_host, write_json, AccuracyError, saved_page_state, discontinued_limit

BASE='https://www.dutchimports.co.uk'
ROOTS={'hot-items-now','new-stock','stock-back-in','animals','furniture','outdoors','accessories','mirrors','christmas','clearance'}
HEADERS=['Title','SKU','Min Qty','Stock Status','Restock Date','Next Available','Price','Category','Subcategory','Product URL']
WATCHED_SKUS='9259 2863 1464 2862 2878'.split()


def price(value):
    match=re.fullmatch(r'£\s*([\d,]+(?:\.\d{2})?)',value.strip())
    require(match is not None,'Dutch Imports trade price missing or unrecognised; no price fallback was used.')
    return '£'+match[1]


def stock(status,message,strict=True):
    combined=' '.join([status,message]).strip()
    if re.search(r'back\s+in\s+stock|coming\s+soon|arriving',combined,re.I):
        return 'Out of Stock',message or status
    if re.search(r'out of stock',combined,re.I):return 'Out of Stock',''
    if re.fullmatch(r'in stock',status,re.I):return 'In Stock',''
    if strict:require(False,'Dutch Imports stock status missing or unrecognised; stopped rather than assuming In Stock.')
    return '',''


def parse_cards(doc,source,category,subcategory):
    rows=[]
    seen={}
    for card in doc.select('.product-block > a[href]'):
        info=text(card.select_one('.product-information'))
        sku=re.search(r'\bSN:\s*(\d+)\b',info)
        require(sku is not None,'Dutch Imports listing product SKU missing.')
        url=same_host(card['href'],BASE+'/')
        require(re.search(r'/products/.+-\d+$',urlparse(url).path),'Dutch Imports listing product URL changed.')
        title=text(card.select_one('.product-name'))
        require(title,f'Dutch Imports {sku[1]}: product title missing.')
        pack=re.search(r'(\d+)\s*per box',info,re.I)
        block=card.parent
        qty=block.select_one('input[name="qty"]')
        minimum=pack[1] if pack else qty.get('min','') if qty else ''
        require(not minimum or (minimum.isdigit() and int(minimum)>0),f'Dutch Imports {sku[1]}: invalid minimum quantity.')
        if pack and qty:
            require(not qty.get('min') or qty['min']==minimum,f'Dutch Imports {sku[1]}: displayed pack size conflicts with order minimum.')
        status,restock=stock(text(card.select_one('.product-stock .float-left')),text(card.select_one('.out-of-stock-message')) or text(card.select_one('.product-notes')),strict=False)
        row={'Title':title,'SKU':sku[1],'Min Qty':minimum,'Stock Status':status,'Restock Date':restock,
                     'Price':price(text(card.select_one('.product-stock .float-right'))),'Category':category,
                     'Subcategory':subcategory,'Product URL':url}
        if url in seen:
            require(row==seen[url],f'Dutch Imports {sku[1]}: repeated listing cards have conflicting data.')
            continue
        seen[url]=row
        rows.append(row)
    return rows


def parse_detail(doc,url):
    region=doc.select_one('#product-details')
    require(region is not None,'Dutch Imports main product region missing; trade session may have expired.')
    sku=re.search(r'\bSN:\s*(\d+)\b',text(region))
    require(sku is not None,'Dutch Imports detail SKU missing.')
    info=doc.select_one('#product-information')
    availability=next((p for p in info.select('p') if text(p).startswith('Availability:')),None) if info else None
    status,restock=stock(text(availability).removeprefix('Availability:').strip(),text(info.select_one('.out-of-stock-message')) if info else '')
    qty=doc.select_one('#cart input[name="qty"]')
    raw_price=text(region.select_one('.unit-price')).removeprefix('Unit Price:').strip()
    return {'Title':text(region.select_one('h1')),'SKU':sku[1],'Price':price(raw_price),'Stock Status':status,
            'Restock Date':restock,'Min Qty':qty.get('min','') if qty else '', 'Product URL':url}


def listing_routes(doc):
    routes={}
    for link in doc.select('a[href]'):
        path=urlparse(urljoin(BASE,link['href'])).path.rstrip('/')
        parts=path.strip('/').split('/')
        if len(parts) not in (2,3) or parts[0]!='products':continue
        if parts[-1]=='view-all' or parts[1] not in ROOTS or re.search(r'-\d+$',parts[-1]):continue
        label=text(link)
        if not label:continue
        routes.setdefault(path,label)
    roots={path:label for path,label in routes.items() if path.count('/')==2}
    require(roots,'Dutch Imports live category navigation missing.')
    result=[]
    for path,label in routes.items():
        parts=path.strip('/').split('/')
        parent='/products/'+parts[1]
        if parent not in roots:continue
        result.append((BASE+path+'/view-all',roots[parent],label if len(parts)==3 else ''))
    # Main categories first provide a catch-all for products outside subcategories.
    return sorted(result,key=lambda r:bool(r[2]))


def known_products():
    result={sku:{'SKU':sku,'Category':'','Subcategory':''} for sku in WATCHED_SKUS}
    for name,key in [('dutch_imports_known_products.json','products'),('dutch_imports_bulk_checkpoint.json','rows')]:
        path=Path.cwd()/name
        if not path.exists():continue
        try:
            rows=json.loads(path.read_text(encoding='utf8'))[key]
            require(isinstance(rows,list),'Dutch Imports coverage history is invalid.')
            for row in rows:
                require(isinstance(row,dict) and row.get('SKU'),'Dutch Imports coverage history contains an invalid identity.')
                result[str(row['SKU'])]={key:row.get(key,'') for key in ('SKU','Category','Subcategory','Product URL')}
        except (OSError,ValueError,KeyError) as exc:
            raise AccuracyError('Dutch Imports coverage history cannot be read; refusing to silently drop known products.') from exc
    return list(result.values())


def recover_known_products(run,nav,collected,known):
    missing=[entry for entry in known if entry['SKU'] not in collected]
    run.discovery['recovered_by_search']=0
    if not missing:return
    form=nav.select_one('form[action*="/products/search"]')
    require(form,'Dutch Imports website search form missing; cannot verify known-product coverage.')
    data={i['name']:i.get('value','') for i in form.select('input[type="hidden"][name]')}
    limit=discontinued_limit(len(known))

    def gone_note(how):
        run.discovery['not_found_on_website']=run.discovery.get('not_found_on_website',0)+1
        require(run.discovery['not_found_on_website']<=limit,
                f'Dutch Imports: more than {limit} previously seen products appear discontinued in one run; '
                'the supplier website or search may be faulty, so this export needs review.')
        run.issue(sku,'Website availability','Previously seen product is no longer on the supplier website (discontinued); excluded from this export.')
        run.check(sku,['SKU'],how)
        print(f'Dutch Imports coverage: {sku} is no longer on the website; excluded.',flush=True)

    for entry in missing:
        sku=entry['SKU']
        response=run.client.post(same_host(form['action'],BASE+'/'),data={**data,'terms':sku},headers={'Referer':run.client.base})
        search_doc=soup(response.text)
        rows=[r for r in parse_cards(search_doc,response.url,entry.get('Category',''),entry.get('Subcategory','')) if r['SKU']==sku]
        search_text=text(search_doc)
        if not rows and not search_doc.select('.product-block') and re.search(r'\bsearch\s+returned\s+0\s+results\b',search_text,re.I):
            gone_note('Supplier search explicitly returned zero results; no saved product data reused.')
            continue
        require(rows or search_doc.select('.product-block'),
                f'Dutch Imports {sku}: known product missing from categories and exact website search; coverage could not be verified.')
        if not rows:
            # Search matches partial numbers (1416 also returns 11416). Check the
            # saved product page before deciding the product is discontinued.
            state,found=saved_page_state(run.client,entry.get('Product URL'),sku,
                                         lambda d:d.select_one('#product-details') is not None,
                                         lambda r,u:parse_detail(soup(r.text),u))
            if state=='gone':
                gone_note(f'Supplier search returned only other SKUs and {found}; no saved product data reused.')
                continue
            rows=[{'Title':found['Title'],'SKU':sku,'Min Qty':found['Min Qty'],'Stock Status':found['Stock Status'],
                   'Restock Date':found['Restock Date'],'Price':found['Price'],'Category':entry.get('Category',''),
                   'Subcategory':entry.get('Subcategory',''),'Product URL':found['Product URL']}]
        require(len(rows)==1,f'Dutch Imports {sku}: known product missing from categories and exact website search; coverage could not be verified.')
        row=rows[0]
        detail=parse_detail(soup(run.client.get(row['Product URL']).text),row['Product URL'])
        require(detail['SKU']==sku,f'Dutch Imports {sku}: search/detail product identity mismatch.')
        if not detail['Min Qty']:detail.pop('Min Qty')
        row.update(annotate(detail,row['Product URL']))
        row['Data Notes']='Not listed in scanned categories; recovered through exact website search.'
        if not row['Category']:
            row['Data Notes']+=' Category is not displayed; left blank.'
            run.issue(sku,'Category',row['Data Notes'])
        collected[sku]=row
        run.rows=[r for r in collected.values() if not r['Min Qty'] or int(r['Min Qty'])<=4]
        if hasattr(run,'checkpoint'):run.checkpoint()
        run.discovery['recovered_by_search']+=1
        run.check(sku,['SKU','Price','Stock Status','Min Qty'],'category omission recovered from website search and main product page')
        print(f'Dutch Imports coverage: recovered {sku} through exact website search.',flush=True)


def scrape(run):
    run.scope='Live Dutch Imports categories/subcategories plus known products recovered through website search; authenticated displayed prices; exclude minimum order quantity >4.'
    known=known_products() if not run.sample else []
    c=run.client
    nav=c.login()
    routes=listing_routes(nav)
    collected={}
    resolved=set()
    fields=['Title','SKU','Price','Stock Status','Restock Date','Min Qty']
    for base,category,subcategory in routes:
        pending=[base]
        visited=set()
        category_seen=set()
        while pending:
            url=pending.pop(0)
            if url in visited:continue
            visited.add(url)
            response=c.get(url)
            require(urlparse(response.url).path.rstrip('/')==urlparse(url).path.rstrip('/'),f'Dutch Imports {category}/{subcategory}: listing redirected; catalogue scope needs review.')
            doc=soup(response.text)
            require(doc.select_one('h1') is not None,'Dutch Imports listing page missing heading.')
            rows=parse_cards(doc,url,category,subcategory)
            require(not category_seen.intersection(r['Product URL'] for r in rows),'Dutch Imports pagination repeated products.')
            category_seen.update(r['Product URL'] for r in rows)
            for row in rows:
                key=row['SKU']
                product_url=row['Product URL']
                if not row['Stock Status']:
                    detail=parse_detail(soup(c.get(product_url).text),product_url)
                    require(detail['SKU']==row['SKU'],f'Dutch Imports {row["SKU"]}: detail SKU mismatch.')
                    if not detail['Min Qty']:detail.pop('Min Qty')
                    row.update(annotate(detail,product_url))
                    run.check(row['SKU'],['Stock Status'],'missing listing stock resolved from main product page')
                if key in collected:
                    old=collected[key]
                    different=[f for f in fields if old[f]!=row[f] and not (f=='Min Qty' and (not old[f] or not row[f]))]
                    if different and key not in resolved:
                        detail=parse_detail(soup(c.get(product_url).text),product_url)
                        require(detail['SKU']==row['SKU'],f'Dutch Imports {row["SKU"]}: detail SKU mismatch.')
                        old.update(annotate(detail,product_url))
                        resolved.add(key)
                        run.check(row['SKU'],different,'category conflict resolved from main product page')
                    elif not old['Min Qty'] and row['Min Qty']:old['Min Qty']=row['Min Qty']
                    old['Category']='; '.join(dict.fromkeys(old['Category'].split('; ')+[category]))
                    if subcategory:
                        names=old['Subcategory'].split('; ') if old['Subcategory'] else []
                        if subcategory not in names:names.append(subcategory)
                        old['Subcategory']='; '.join(names)
                else:collected[key]=annotate(row,url)
            for link in doc.select('a[href]'):
                target=urljoin(url,link['href'])
                if urlparse(target).path==urlparse(url).path and re.search(r'(?:\?|&)page=\d+',target) and target not in visited:
                    pending.append(same_host(target,BASE+'/'))
            if run.sample:break
        run.discovery[base]={'seen':len(category_seen),'pages':len(visited)}
        run.rows=[r for r in collected.values() if not r['Min Qty'] or int(r['Min Qty'])<=4]
        print(f'Dutch Imports {category}/{subcategory or "all"}: {len(category_seen)} products; {len(collected)} unique; {len(run.rows)} within minimum-order scope.',flush=True)
        run.checkpoint()
        if run.sample and len(run.rows)>=run.sample:break
    require(collected,'Dutch Imports live catalogue returned no products.')
    if not run.sample:
        try:
            recover_known_products(run,nav,collected,known)
        finally:
            run.rows=[r for r in collected.values() if not r['Min Qty'] or int(r['Min Qty'])<=4]
        write_json(Path.cwd()/'dutch_imports_known_products.json',{'version':1,'products':[
            {key:r.get(key,'') for key in ('SKU','Category','Subcategory','Product URL')} for r in collected.values()]})
        run.rows=[r for r in collected.values() if not r['Min Qty'] or int(r['Min Qty'])<=4]
    if run.sample:run.rows=run.rows[:run.sample]
    # Check price/stock/pack identity on a spread of main product pages.
    count=min(12,len(run.rows))
    for index in sorted({round(i*(len(run.rows)-1)/max(1,count-1)) for i in range(count)}):
        row=run.rows[index]
        detail=parse_detail(soup(c.get(row['Product URL']).text),row['Product URL'])
        for field in fields:
            if field=='Min Qty' and not detail[field]:continue
            require(row[field]==detail[field],f'Dutch Imports {row["SKU"]}: listing and main product page disagree on {field}; retry for a consistent snapshot.')
        run.check(row['SKU'],fields)
    for row in run.rows:
        if not row['Min Qty']:
            run.issue(row['SKU'],'Min Qty','No pack size or order minimum displayed; left blank and retained for review.')
    run.discovery['products_discovered']=len(collected)
    run.discovery['excluded_by_minimum_order_filter']=sum(bool(r['Min Qty']) and int(r['Min Qty'])>4 for r in collected.values())
    run.complete=True
