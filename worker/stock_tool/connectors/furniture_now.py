"""
connectors/furniture_now.py
Fetcher for Furniture Now (Furniture Link) — brand id 8.

Previous version of this connector assumed the stock feed lived behind
a Magento login at furniture-to-go.co.uk. That was wrong — this brand's
real stock feed is a public, no-login JS-rendered (Next.js) catalogue
at stock.furniturelinkuk.co.uk. A plain requests/BeautifulSoup fetch
only sees an empty shell there, because the product grid is filled in
by client-side JS after load — Playwright renders it like a real
browser would.

Pagination is ?pageIndex=1, 2, 3... (10 products per page). Rather than
hardcoding a page count (which will drift as stock/products change),
this walks pages until one comes back with zero product cards.

Each product card looks like:

    In stock:
        <h6 class="rating">ACE-169-TN</h6><h6>Ace Bench - Tan</h6>
        ...
        <div class="instock-cls">20 in Stock</div>

    Out of stock (with a restock date):
        <h6 class="rating">ACE-169-BK</h6><h6>Ace Bench - Black</h6>
        ...
        <div class="outofstock-cls">Out of Stock</div>
        <div class="outofstock-cls">20 due on 07/09/2026</div>

Run directly to test:
    python connectors/furniture_now.py
"""
import re
import sys
from pathlib import Path

import pandas as pd
from playwright.sync_api import sync_playwright

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from connectors.base import FetchError, save_incoming
else:
    from .base import FetchError, save_incoming

BRAND_ID = 8
BRAND_NAME = "Furniture Now (Furniture Link)"
BRAND_SLUG = "furniture_now"
FREQUENCY_DAYS = 7

BASE_URL = "http://stock.furniturelinkuk.co.uk/"
MAX_PAGES = 200  # safety cap so a bug can't loop forever
DUE_PATTERN = re.compile(r"(\d+)\s+due on\s+(\d{1,2}/\d{1,2}/\d{2,4})", re.IGNORECASE)
QTY_PATTERN = re.compile(r"(\d+)\s+in Stock", re.IGNORECASE)


def _parse_page(page) -> list[dict]:
    """
    Extract every product card on the currently-loaded page.

    Pulls all cards' data out in ONE JavaScript round-trip via
    page.evaluate(), rather than looping with individual Playwright
    locator calls (cards.nth(i).inner_text() etc.) — each of those is
    a separate round-trip to the browser process, and since this
    site's pagination is cumulative (a late page can have hundreds of
    stacked-up cards, see fetch() below), that loop was the actual
    cause of the connector timing out at 180s. One JS call reading the
    whole page's data at once is dramatically faster regardless of
    how many cards are on it.
    """
    raw = page.evaluate("""
        () => Array.from(document.querySelectorAll('.product-detail')).map(card => {
            const headings = card.querySelectorAll('h6');
            if (headings.length < 2) return null;
            const inStockEl = card.querySelector('.instock-cls');
            const outOfStockEls = Array.from(card.querySelectorAll('.outofstock-cls'));
            return {
                sku: headings[0].innerText.trim(),
                title: headings[1].innerText.trim(),
                inStockText: inStockEl ? inStockEl.innerText.trim() : null,
                outOfStockTexts: outOfStockEls.map(el => el.innerText.trim()),
            };
        }).filter(Boolean)
    """)

    rows = []
    for item in raw:
        sku = item["sku"]
        title = item["title"]
        if not sku:
            continue

        if item["inStockText"]:
            m = QTY_PATTERN.search(item["inStockText"])
            qty = int(m.group(1)) if m else 0
            rows.append({
                "SKU": sku,
                "Title": title,
                "Quantity": qty,
                "Stock Status": "In Stock",
                "Next Available Date": "",
            })
        elif item["outOfStockTexts"]:
            # First .outofstock-cls div is the literal "Out of Stock"
            # label; a second one (if present) carries the restock
            # info as "<qty> due on <date>".
            due_text = next(
                (t for t in item["outOfStockTexts"] if "due on" in t.lower()), ""
            )
            m = DUE_PATTERN.search(due_text)
            next_qty = int(m.group(1)) if m else ""
            next_date = m.group(2) if m else ""

            rows.append({
                "SKU": sku,
                "Title": title,
                "Quantity": 0,
                "Stock Status": "Out of Stock",
                "Next Available Date": next_date,
                "Next Available Qty": next_qty,
            })
        else:
            # Neither class present — unexpected layout, skip rather
            # than guess, but keep the row visible in the output so
            # it's easy to spot and investigate.
            rows.append({
                "SKU": sku,
                "Title": title,
                "Quantity": "",
                "Stock Status": "UNKNOWN — check site layout",
                "Next Available Date": "",
            })

    return rows


def fetch() -> Path:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(user_agent="Mozilla/5.0")

        # Images/fonts/stylesheets aren't needed to read the product
        # grid — blocking them cuts load time a lot, since this page
        # loads a full product-image grid on every single page.
        page.route(
            "**/*",
            lambda route: route.abort()
            if route.request.resource_type in ("image", "font", "stylesheet", "media")
            else route.continue_(),
        )

        def load_page(page_index: int, retries: int = 2) -> list[dict]:
            """
            Load one page and return its parsed rows.

            A page coming back empty gets re-checked before being
            trusted — a transient slow render (missing the 10s
            selector wait just that once) previously caused a false
            "this page is empty" result that made the search stop
            early and under-fetch the real catalogue. Real "past the
            last page" pages are reliably empty on every attempt;
            a genuine blip usually isn't.
            """
            url = f"{BASE_URL}?pageIndex={page_index}"
            for attempt in range(retries + 1):
                # domcontentloaded + waiting for the actual product
                # cards is far faster and more reliable here than
                # "networkidle", which stalls waiting for background
                # analytics/tracking requests to go quiet and can eat
                # the full timeout.
                page.goto(url, wait_until="domcontentloaded", timeout=30000)
                try:
                    page.wait_for_selector(".product-detail", timeout=10000)
                except Exception:
                    pass  # might mean genuinely empty, or might be a slow render — verify below
                rows = _parse_page(page)
                if rows:
                    return rows
                if attempt < retries:
                    print(f"    page {page_index} came back empty "
                          f"(attempt {attempt + 1}/{retries + 1}) — retrying "
                          f"before trusting it...")
                    page.wait_for_timeout(1500)
            return []

        try:
            # IMPORTANT: this site's pagination is cumulative, not
            # per-page — ?pageIndex=N returns ALL products from page 1
            # through N stacked together (confirmed: page 1 had 20
            # products, page 2 had 30, page 3 had 40... each +10). It
            # doesn't grow forever though — past the real last page it
            # snaps to 0 products rather than staying flat, so the
            # single highest pageIndex that still returns products
            # already contains the ENTIRE catalogue in one page load.
            # No need to walk every page — just find that one page.

            # Exponential search for an upper bound where it's empty
            lo, lo_rows = 1, load_page(1)
            print(f"  probe page {lo}: {len(lo_rows)} products")
            hi = 2
            hi_rows = load_page(hi)
            print(f"  probe page {hi}: {len(hi_rows)} products")
            while hi_rows and hi < MAX_PAGES:
                lo, lo_rows = hi, hi_rows
                hi = min(hi * 2, MAX_PAGES)
                hi_rows = load_page(hi)
                print(f"  probe page {hi}: {len(hi_rows)} products")

            # Binary search between last known-good (lo) and first
            # empty (hi) for the exact highest non-empty page
            while hi - lo > 1:
                mid = (lo + hi) // 2
                mid_rows = load_page(mid)
                print(f"  probe page {mid}: {len(mid_rows)} products")
                if mid_rows:
                    lo, lo_rows = mid, mid_rows
                else:
                    hi = mid

            print(f"  using page {lo} (last non-empty, {len(lo_rows)} products)")
            all_rows = lo_rows
        finally:
            browser.close()

    if not all_rows:
        raise FetchError(
            "Furniture Now scrape returned zero products — site layout "
            "may have changed. Run connectors/furniture_now.py directly "
            "to see which page failed."
        )

    df = pd.DataFrame(all_rows)
    # Safety net: dedupe by SKU in case the cumulative-page assumption
    # above ever breaks (e.g. site behaviour changes) — keep the last
    # occurrence since later renders are the most complete/current.
    before = len(df)
    df = df.drop_duplicates(subset="SKU", keep="last")
    if len(df) < before:
        print(f"  removed {before - len(df)} duplicate SKU rows")

    content = df.to_csv(index=False).encode()
    return save_incoming(BRAND_SLUG, content, ext="csv")


if __name__ == "__main__":
    try:
        path = fetch()
        lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
        print(f"✅ {BRAND_NAME} — {path.name} ({path.stat().st_size:,} bytes, {len(lines)} lines)")
        print(f"   Header: {lines[0] if lines else '(empty)'}")
    except FetchError as e:
        print(f"❌ {e}")
        sys.exit(1)
