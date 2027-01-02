"""Bounded fresh product-page retrieval with isolated HTTP sessions."""
from concurrent.futures import ThreadPoolExecutor
from threading import local
import time

from urllib.parse import urlparse

from .core import annotate, require, soup, AccuracyError


class ProductRedirected(AccuracyError):
    """The product's own page now sends visitors to a different page."""


def _path(url):
    return urlparse(url or '').path.rstrip('/').lower()


def product_batches(client, entries, parser, url_key='Product URL', workers=3, max_attempts=1):
    state = local()
    readers = []

    def fetch(entry):
        try:
            if not hasattr(state, 'client'):
                state.client = client.fork() if hasattr(client, 'fork') else client
                readers.append(state.client)
            url = entry[url_key]
            for attempt in range(max_attempts):
                try:
                    response = state.client.get(url)
                    final = getattr(response, 'url', url) or url
                    if _path(final) != _path(url):
                        raise ProductRedirected(f'{entry["SKU"]}: product page now redirects to {urlparse(final).path}.')
                    try:
                        row = parser(soup(response.text))
                    except Exception as exc:
                        doc = soup(response.text)
                        title = doc.title.get_text(' ', strip=True)[:120] if doc is not None and doc.title else '(no title)'
                        raise type(exc)(f'{exc} Response URL: {response.url}; title: {title}; bytes: {len(response.text)}.') from exc
                    require(str(row['SKU']) == str(entry['SKU']),
                            f'{entry["SKU"]}: live product page returned a different SKU.')
                    return entry, annotate(row, response.url), None
                except Exception as exc:
                    key=getattr(state.client,'last_cache_key',None)
                    if key:state.client.cache.pop(key,None)
                    if attempt + 1 == max_attempts or isinstance(exc, ProductRedirected):raise
                    time.sleep(attempt + 1)
        except Exception as exc:
            reader=getattr(state,'client',None)
            if reader is not None and getattr(reader,'last_cache_key',None):reader.cache.pop(reader.last_cache_key,None)
            return entry, None, exc

    workers = workers if hasattr(client, 'fork') else 1
    try:
        with ThreadPoolExecutor(max_workers=workers) as pool:
            for offset in range(0, len(entries), workers):
                yield list(pool.map(fetch, entries[offset:offset + workers]))
    finally:
        for reader in readers:
            if reader is not client:
                client.requests += reader.requests
                if hasattr(client, 'cache_hits'):client.cache_hits += reader.cache_hits
                reader.session.close()
