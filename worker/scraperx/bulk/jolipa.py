import re
import json
from concurrent.futures import ThreadPoolExecutor
from threading import local
from datetime import datetime
from pathlib import Path
from urllib.parse import urljoin, urlparse, parse_qs

from .core import annotate, require, soup, text, present, AccuracyError, same_host, write_json, saved_page_state, discontinued_limit
from .jolipa_coverage import WATCHED_SKUS
from .jolipa_known_baseline import PRODUCTS as BASELINE_PRODUCTS

DETAIL_WORKERS = 4
# Explicitly approved products bypass only the minimum-order exclusion.
MINIMUM_ORDER_EXCEPTIONS = frozenset({"50753"})
# Sold-out products drop off Jolipa's catalogue listings and can only be found
# again by SKU. A run with less history than this cannot prove it is complete.
MIN_KNOWN_PRODUCTS = 2000
KNOWN_FIELDS = ('SKU','Season','Collection','Category','Product URL')


def fetch_details(client, entries):
    """Bound outstanding work; never share a requests session between threads."""
    workers = DETAIL_WORKERS if hasattr(client, 'fork') else 1
    state = local()
    readers = []

    def fetch(entry):
        url = entry['Product URL']
        try:
            if not hasattr(state, 'client'):
                state.client = client.fork(independent_login=True) if workers > 1 else client
                readers.append(state.client)
            # Separate authenticated sessions avoid the supplier's shared-session
            # request bottleneck. Login is once per worker, not per product.
            if workers > 1 and not state.client.authenticated:
                state.client.login()
            row = parse_detail(state.client.get(url).text, url)
            require(row['SKU'] == entry['SKU'], f'{entry["SKU"]}: detail page SKU mismatch.')
            # Timestamp the response, rather than when its batch is consumed.
            return entry, annotate(row, url), None
        except Exception as exc:
            reader=getattr(state,'client',None)
            if reader is not None and getattr(reader,'last_cache_key',None):reader.cache.pop(reader.last_cache_key,None)
            return entry, None, exc

    try:
        with ThreadPoolExecutor(max_workers=workers) as pool:
            for offset in range(0, len(entries), workers):
                # Only one small batch is outstanding. A failed product cannot
                # trigger thousands of background requests or lose their rows.
                yield list(pool.map(fetch, entries[offset:offset + workers]))
    finally:
        for reader in readers:
            if reader is not client:
                client.requests += reader.requests
                if hasattr(client, 'cache_hits'):client.cache_hits += reader.cache_hits
                reader.session.close()

HEADERS=['Season','Collection','Category','Product Title','SKU','Unit Price','Retail Price',
         'Stock Status','Back in Stock Date','Restock Week','Restock Dates','Min Qty','Product URL']


def format_availability(row):
    raw=row.get('Website Stock Status') or row.get('Stock Status','')
    row['Website Stock Status']=raw
    dates=row.get('Restock Dates','')
    match=re.search(r'\d{2}/\d{2}\s*[-–]\s*(\d{2}/\d{2}/\d{4})',dates or raw)
    back=''
    if match:
        try:
            back=datetime.strptime(match[1],'%d/%m/%Y').strftime('%d/%m/%Y')
        except ValueError:
            raise AccuracyError(f'Jolipa {row.get("SKU", "")}: invalid back-in-stock date displayed on product page.') from None
    if re.search(r'\bin\s+stock\s+from\b',raw,re.I):
        status='Out of Stock'
    elif re.search(r'pre[\s-]*order',raw,re.I):
        status='Pre Order'
    elif re.search(r'out of stock',raw,re.I):
        status='Out of Stock'
    elif is_in_stock(raw):
        status='In Stock'
    else:
        require(False,f'Jolipa {row.get("SKU", "")}: stock wording is unrecognised ({raw}); export needs review.')
    row['Stock Status']=status
    row['Back in Stock Date']=back if status!='In Stock' else ''
    return row


def stock_fields(region):
    labels=[text(n) for n in region.select('.on-stock,.text-success,.text-warning') if text(n)]
    warning=' '.join(labels)
    week=re.search(r'\bw\d{1,2}/\d{4}',warning,re.I)
    dates=re.search(r'\d{2}/\d{2}\s*[-–]\s*\d{2}/\d{2}/\d{4}',warning)
    if week:
        status=next((t for t in labels if week[0] in t),warning)
    else:
        status=next((t for t in labels if re.search(r'available|stock|order',t,re.I)), '')
    return status,week[0] if week else '',dates[0] if dates else ''


def price_text(region):
    active='promotion-active' in region.get('class',[])
    selector='.show-promotion-active .price-promo' if active else '.hide-promotion-active .price'
    return text(region.select_one(selector))


def detail_labels(doc,url):
    links=[a for a in doc.select('.breadcrumbs a[href]')
           if '/en/products/' in a['href'] and urlparse(a['href']).path.rstrip('/')!='/en/products']
    labels={'Season':'','Collection':'','Category':''}
    season=re.search(r'/(summer|winter)-(\d{4})/',urlparse(url).path)
    if season:
        labels['Season']=f'{season[1].title()} {season[2]}'
    if links:
        labels['Collection']=text(links[0])
        if len(links)>1:
            labels['Category']=text(links[-1])
    return labels


def parse_detail(html,url):
    doc=soup(html)
    region=doc.select_one('.productdetail')
    require(region is not None,'Jolipa detail page missing its product region.')
    title=text(region.select_one('h3.product-title b'))
    sku=re.search(r'\(([^)]+)\)',text(region.select_one('h3.product-title span')))
    prices=region.select_one('.product-prices')
    require(prices is not None,'Jolipa product prices missing.')
    # Restrict price selectors to main product, never related-product cards.
    active='promotion-active' in region.get('class',[])
    unit=text(prices.select_one('.price-promo' if active else '.hide-promotion-active .price'))
    retail=text(prices.select_one('.product-price'))
    qty=region.select_one('select.addProductCnt option,select.stepper option')
    minimum=(qty.get('value') or text(qty)) if qty else ''
    stock,week,dates=stock_fields(region)
    missing=[field for field,value in [('Product Title',title),('SKU',sku),('Unit Price',unit),('Stock Status',stock)] if not value]
    require(not missing,f'Jolipa detail fields incomplete at {urlparse(url).path}: missing {", ".join(missing)}.')
    require(not minimum or (minimum.isdigit() and int(minimum)>0),f'Jolipa invalid minimum order quantity at {urlparse(url).path}.')
    return format_availability({**detail_labels(doc,url),'Product Title':title,'SKU':sku[1],'Unit Price':unit,'Retail Price':retail,
            'Stock Status':stock,'Restock Week':week,'Restock Dates':dates,'Min Qty':minimum,'Product URL':url})


def scrape(run):
    from scrapers.jolipa import CATALOG_SECTIONS, FURNITURE_SUBCATS
    run.scope='Existing Summer/Winter 2026 sections plus known products recovered through website search; exclude immediately available products with minimum order quantity >4, except approved SKU 50753.'
    known = load_known_products() if not run.sample else []
    if not run.sample:
        require(len(known) >= MIN_KNOWN_PRODUCTS,
                f'Jolipa product history has only {len(known)} products (expected at least {MIN_KNOWN_PRODUCTS}); '
                'sold-out products could be missed, so this export needs review.')
    saved = []  # Every product's price and availability must be retrieved now.
    # Keep saved progress intact if login or catalogue discovery fails.
    run.rows = saved.copy()
    c=run.client
    c.login()
    collected={}
    for root,season,collection,category,drill in CATALOG_SECTIONS:
        pending=[(root,category)]
        visited=set()
        while pending:
            base,label=pending.pop(0)
            if base in visited: continue
            visited.add(base)
            response=c.get(base)
            require(urlparse(response.url).path.rstrip('/')==urlparse(base).path.rstrip('/'),
                    f'Jolipa {season}/{label} redirected to a different catalogue; scope needs review.')
            doc=soup(response.text)
            paging=doc.select_one('.paging-tools')
            require(paging is not None,f'Jolipa {season}/{label}: listing controls missing.')
            if drill and base==root:
                for link in doc.select('a[href]'):
                    href=urljoin('https://www.jolipa.com/',link['href'])
                    if href.startswith(root):
                        slug=href[len(root):].strip('/')
                        if slug in FURNITURE_SUBCATS:
                            pending.append((href,text(link) or slug))
            payload={'lang':'en','m':'getProducts','page':1,'baseurl':paging.get('data-baseurl',''),
                     'categoryid':paging.get('data-categoryid',''),'from':paging.get('data-from',''),
                     'to':paging.get('data-to',''),'nextstocktime':'','promotionDetail':0,
                     'promotionDetailQuery':'','sort':'','limit':120,'query':paging.get('data-query','')}
            data=c.post('https://www.jolipa.com/ajax/',data=payload).json()
            expected=int(data['totalItems'])
            category_seen=set()
            for page in range(1,1001):
                # AJAX page parameter repeats page one on this site; use actual GET pagination.
                response=c.get(base,params={'page':page})
                doc=soup(response.text)
                cards=doc.select('.product-list-item')
                require(cards or expected==0,f'Jolipa {label}: prematurely empty page.')
                page_ids=set()
                for card in cards:
                    link=card.select_one('a.product-list-item-link')
                    sku=text(card.select_one('p.text-sm'))
                    require(link and sku,f'Jolipa {label}: product identity missing from listing.')
                    require(sku not in page_ids and sku not in category_seen,'Jolipa pagination repeated a SKU.')
                    page_ids.add(sku)
                    url=urljoin('https://www.jolipa.com/',link['href'])
                    if url not in collected:
                        collected[url]={'Season':season,'Collection':collection,'Category':label,'SKU':sku,'Product URL':url}
                category_seen.update(page_ids)
                print(f'Jolipa {season}/{label}: {len(category_seen)}/{expected} listing products.',flush=True)
                if run.sample and len(collected)>=run.sample: break
                if len(category_seen)>=expected:
                    require(len(category_seen)==expected,f'Jolipa {label}: count exceeds expected catalogue count.')
                    break
            else:
                require(False,'Jolipa page limit exceeded.')
            run.discovery[f'{season}/{label}']={'expected':expected,'seen':len(category_seen)}
            run.checkpoint()
            if run.sample and len(collected)>=run.sample: break
        if run.sample and len(collected)>=run.sample: break
    require(collected,'Jolipa catalogue discovery returned no products.')
    coverage_failure=''
    if not run.sample:
        try:
            recover_known_products(run, collected, known)
        except AccuracyError as exc:
            coverage_failure=str(exc)
        if not coverage_failure:
            write_json(Path.cwd()/'jolipa_known_products.json',
                       {'version':1,'products':list(collected.values())})
    candidates=list(collected.values())
    if run.sample: candidates=candidates[:run.sample]
    collect_details(run,candidates,saved)
    if coverage_failure:raise AccuracyError(coverage_failure)
    run.complete=True


def load_known_products():
    """Keep coverage history separate from resume data and live field values."""
    result={sku:{'SKU':sku,'Season':'','Collection':'','Category':''} for sku in WATCHED_SKUS}
    # Bundled history first, so a fresh install or another PC is never less complete.
    for values in BASELINE_PRODUCTS:
        entry=dict(zip(KNOWN_FIELDS,values))
        result[entry['SKU']]=entry
    for name,key in [('jolipa_known_products.json','products'),('jolipa_bulk_checkpoint.json','rows')]:
        path=Path.cwd()/name
        if not path.exists():
            continue
        try:
            data=json.loads(path.read_text(encoding='utf8'))
            rows=data[key]
            require(isinstance(rows,list),'Jolipa coverage history is invalid; products cannot be verified.')
            for row in rows:
                require(isinstance(row,dict) and row.get('SKU'),'Jolipa coverage history contains an invalid product identity.')
                result[str(row['SKU'])]={key:row.get(key,'') for key in
                                        ('SKU','Season','Collection','Category','Product URL')}
        except (OSError,ValueError,KeyError) as exc:
            raise AccuracyError('Jolipa coverage history cannot be read; refusing to silently drop previously known products.') from exc
    return list(result.values())


def recover_known_products(run,collected,known):
    seen={entry['SKU'] for entry in collected.values()}
    missing=[entry for entry in known if entry['SKU'] not in seen]
    run.discovery['coverage_products_checked']=len(known)
    run.discovery['recovered_by_search']=0
    limit=discontinued_limit(len(known))
    for entry in missing:
        sku=entry['SKU']
        response=run.client.post('https://www.jolipa.com/ajax/',
                                 data={'lang':'en','m':'getAutocompleteSearch','term':sku})
        payload=response.json()
        search_doc=soup(payload.get('html',''))
        cards=search_doc.select('.product-list-item')
        matches=[card for card in cards if text(card.select_one('p.text-sm'))==sku]
        if not matches:
            # Search excludes some existing out-of-stock pages. Check the live page,
            # using history only as a locator and never as a price/stock source.
            if entry.get('Product URL'):
                url=same_host(entry['Product URL'],'https://www.jolipa.com/')
                require('/en/products/' in urlparse(url).path,f'Jolipa {sku}: saved product URL is outside the catalogue.')
            state,found=saved_page_state(run.client,entry.get('Product URL'),sku,
                                         lambda d:d.select_one('.productdetail') is not None,
                                         lambda r,u:parse_detail(r.text,u))
            if state=='gone':
                run.discovery['not_found_on_website']=run.discovery.get('not_found_on_website',0)+1
                require(run.discovery['not_found_on_website']<=limit,
                        f'Jolipa: more than {limit} previously seen products appear discontinued in one run; '
                        'the supplier website or search may be faulty, so this export needs review.')
                run.issue(sku,'Website availability','Previously seen product is no longer on the supplier website (discontinued); excluded from this export.')
                print(f'Jolipa coverage: {sku} is no longer on the website ({found}); excluded.',flush=True)
                continue
        else:
            require(len(matches)==1,
                    f'Jolipa {sku}: known product missing from catalogue and exact website search; coverage could not be verified.')
            link=matches[0].select_one('a.product-list-item-link[href]')
            require(link,f'Jolipa {sku}: website search result has no product link.')
            url=same_host(link['href'],'https://www.jolipa.com/')
        require('/en/products/' in urlparse(url).path,f'Jolipa {sku}: search returned an unexpected product URL.')
        require(url not in collected,f'Jolipa {sku}: website search returned another product\'s URL.')
        recovered=entry.copy()
        recovered['Product URL']=url
        # Search breadcrumbs supply any missing season/collection metadata during
        # detail parsing; historical price/stock values are never copied.
        collected[url]=recovered
        run.discovery['recovered_by_search']+=1
        print(f'Jolipa coverage: recovered {sku} through website search or its verified live product page.',flush=True)
    run.checkpoint()


def load_resume_rows():
    path=Path.cwd()/'jolipa_bulk_checkpoint.json'
    try:
        checkpoint=json.loads(path.read_text(encoding='utf-8'))
    except (OSError,ValueError):
        raise AccuracyError('Cannot resume Jolipa: no readable checkpoint found. Use START SCRAPING for a fresh run.') from None
    require(checkpoint.get('brand')=='jolipa' and isinstance(checkpoint.get('rows'),list),
            'Cannot resume Jolipa: checkpoint format is invalid. Start a fresh run.')
    rows=checkpoint['rows']
    require(rows and all(isinstance(r,dict) for r in rows),'Cannot resume Jolipa: no completed products are saved. Start a fresh run.')
    return rows


def collect_details(run,candidates,saved):
    c=run.client
    if getattr(c, 'live_only', False):
        saved = []
    current={entry['Product URL']:entry for entry in candidates}
    cached={}
    for row in saved:
        url=row.get('Product URL')
        entry=current.get(url)
        if entry and row.get('SKU')==entry['SKU'] and all(row.get(k) for k in ('Product Title','Unit Price','Stock Status','Retrieved UTC')):
            cached[url]=row.copy()
    # Keep every reusable row in checkpoints even if a new page fails early.
    run.rows=list(cached.values())
    run.discovery['resumed_rows']=len(cached)
    if cached:
        run.scope+=' Resuming saved rows with their original retrieval timestamps; remaining rows fetched live.'
        print(f'Jolipa resume: {len(cached)} saved products; {len(candidates)-len(cached)} product pages to fetch (including filter checks).',flush=True)
    excluded=0
    processed=0

    def accept(entry, row, reused):
        nonlocal excluded, processed
        format_availability(row)
        require(row['SKU']==entry['SKU'],f'{entry["SKU"]}: detail page SKU mismatch.')
        processed+=1
        if excluded_by_minimum(row):
            if reused:
                run.rows.remove(row)
            excluded+=1
            run.discovery.setdefault('minimum_order_exclusions',[]).append(
                {'SKU':row['SKU'],'Min Qty':row['Min Qty'],'Reason':'In Stock; minimum order quantity exceeds 4.'})
            return
        row.update({key:entry[key] for key in ('Season','Collection','Category') if entry.get(key)})
        if not row.get('Category'):
            note='Found through exact website search; product page does not display a category. Left blank.'
            run.issue(row['SKU'],'Category',note)
            row['Data Notes']=note
        if not row.get('Retail Price'):
            run.issue(row['SKU'],'Retail Price','No retail price displayed in main product price block; left blank.')
        if not row['Min Qty']:
            note='No order-quantity selector displayed on the product page; minimum quantity left blank.'
            if is_in_stock(row['Stock Status']):
                note+=' Minimum-order filter cannot be verified for this product; included for review.'
            run.issue(row['SKU'],'Min Qty',note)
            row['Data Notes']=' '.join(filter(None,[row.get('Data Notes',''),note]))
        if not reused:
            run.rows.append(row)

    pending=[]
    for entry in candidates:
        row=cached.get(entry['Product URL'])
        if row is not None:
            accept(entry,row,True)
        else:
            pending.append(entry)
    run.discovery['detail_workers']=DETAIL_WORKERS
    print(f'Jolipa fetching product details with up to {DETAIL_WORKERS} simultaneous requests.',flush=True)
    batches=fetch_details(c,pending)
    last_logged=processed
    try:
        for batch in batches:
            failures=[]
            for entry,row,error in batch:
                if error is not None:
                    failures.append(error)
                else:
                    accept(entry,row,False)
            run.discovery['excluded_by_existing_filter']=excluded
            if failures or processed-last_logged>=25 or processed==len(candidates):
                print(f'Jolipa details: {processed}/{len(candidates)}; {excluded} excluded by existing minimum-order filter.',flush=True)
                run.checkpoint()
                last_logged=processed
            if failures:
                raise failures[0]
    finally:
        batches.close()
    run.discovery['excluded_by_existing_filter']=excluded


def is_in_stock(status):
    return bool(re.search(r'immediately available|^(?:this product is )?in stock$',status,re.I))


def excluded_by_minimum(row):
    if str(row.get('SKU', '')).strip() in MINIMUM_ORDER_EXCEPTIONS:
        return False
    minimum=row.get('Min Qty','')
    return is_in_stock(row['Stock Status']) and bool(minimum) and int(minimum)>4
