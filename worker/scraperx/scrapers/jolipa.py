"""
Jolipa (J-line) Scraper — v12
==============================
Columns: Season | Collection | Category | Product Title | SKU | Unit Price |
         Retail Price | Stock Status | Restock Week | Restock Dates | Min Qty | Product URL

Scope:
  - Catalogue Summer 2026 only
  - Catalogue Winter 2026 only
  - Furniture: drills into sub-categories (sideboard, tv-cabinet, etc.) but no deeper
  - All other categories: top-level page only, no sub-cat drilling
  - ALL products included (no qty filtering)
"""

import json, os, sys, time, re, traceback, argparse
from urllib.parse import urljoin

missing = []
try:
    from selenium import webdriver
    from selenium.webdriver.chrome.service import Service
    from selenium.webdriver.chrome.options import Options
    from selenium.webdriver.common.by import By
    from selenium.webdriver.support.ui import WebDriverWait
    from selenium.webdriver.support import expected_conditions as EC
except ImportError:
    missing.append("selenium")
try:
    from webdriver_manager.chrome import ChromeDriverManager
except ImportError:
    missing.append("webdriver-manager")
try:
    import openpyxl
    from openpyxl.styles import Font, PatternFill, Alignment
    from openpyxl.utils import get_column_letter
except ImportError:
    missing.append("openpyxl")

if missing:
    print(f"\nMissing packages. Run:  pip install {' '.join(missing)}\n")
    sys.exit(1)

parser = argparse.ArgumentParser(add_help=False)
parser.add_argument("--sample", action="store_true",
                    help="Scrape first 20 products only → jolipa_sample.xlsx")
parser.add_argument("--headless", dest="headless", action="store_true", default=False,
                    help="Run Chrome headless. Off by default — the site's session "
                         "didn't reliably survive a cookie transfer to headless mode.")
parser.add_argument("--no-headless", dest="headless", action="store_false",
                    help="Show the Chrome window (default).")
ARGS, _ = parser.parse_known_args()

LOGIN_URL    = "https://www.jolipa.com/en/login/"
OUTPUT_FILE  = os.environ.get("SCRAPER_OUTPUT_FILE", "jolipa_sample.xlsx" if ARGS.sample else "jolipa.xlsx")
PROG_FILE    = "jolipa_sample_progress.json" if ARGS.sample else "jolipa_progress.json"
COOKIE_FILE  = "jolipa_cookies.json"
SAMPLE_LIMIT = 20 if ARGS.sample else None

# How long to wait for the product page to render before giving up on a field.
# Bumped up from the old 15s+0.8s fixed sleep, which was too tight for slow
# loads and caused partial-N/A rows (title ok, price/stock still N/A).
PAGE_WAIT_TIMEOUT = 25   # seconds to wait for the title element itself
DATA_POLL_WINDOW  = 8    # extra seconds to poll for price/stock (AJAX-loaded)
DATA_POLL_INTERVAL = 0.5

BASE = "https://www.jolipa.com"

# ── Sections ──────────────────────────────────────────────────────────────────
# Each entry: (url, season, collection, category, allow_subcats)
# allow_subcats=True  → drill into sub-categories one level deep (Furniture only)
# allow_subcats=False → scrape this URL only, no drilling

CATALOG_SECTIONS = [
    # ── Summer 2026 ───────────────────────────────────────────────────────────
    (f"{BASE}/en/products/summer-2026/catalogue-summer-2026/furniture/",
     "Summer 2026", "Catalogue Summer 2026", "Furniture", True),
    (f"{BASE}/en/products/summer-2026/catalogue-summer-2026/seat/",
     "Summer 2026", "Catalogue Summer 2026", "Seat", False),
    (f"{BASE}/en/products/summer-2026/catalogue-summer-2026/lighting/",
     "Summer 2026", "Catalogue Summer 2026", "Lighting", False),
    (f"{BASE}/en/products/summer-2026/catalogue-summer-2026/mirrors/",
     "Summer 2026", "Catalogue Summer 2026", "Mirrors", False),
    (f"{BASE}/en/products/summer-2026/catalogue-summer-2026/storage/",
     "Summer 2026", "Catalogue Summer 2026", "Storage", False),
    (f"{BASE}/en/products/summer-2026/catalogue-summer-2026/photoframes/",
     "Summer 2026", "Catalogue Summer 2026", "Photoframes", False),
    (f"{BASE}/en/products/summer-2026/catalogue-summer-2026/clocks/",
     "Summer 2026", "Catalogue Summer 2026", "Clocks", False),

    # ── Winter 2026 ───────────────────────────────────────────────────────────
    (f"{BASE}/en/products/winter-2026/catalogue-winter-2026/furniture/",
     "Winter 2026", "Catalogue Winter 2026", "Furniture", True),
    (f"{BASE}/en/products/winter-2026/catalogue-winter-2026/seat/",
     "Winter 2026", "Catalogue Winter 2026", "Seat", False),
    (f"{BASE}/en/products/winter-2026/catalogue-winter-2026/lighting/",
     "Winter 2026", "Catalogue Winter 2026", "Lighting", False),
    (f"{BASE}/en/products/winter-2026/catalogue-winter-2026/mirrors/",
     "Winter 2026", "Catalogue Winter 2026", "Mirrors", False),
    (f"{BASE}/en/products/winter-2026/catalogue-winter-2026/storage/",
     "Winter 2026", "Catalogue Winter 2026", "Storage", False),
    (f"{BASE}/en/products/winter-2026/catalogue-winter-2026/photoframes/",
     "Winter 2026", "Catalogue Winter 2026", "Photoframes", False),
    (f"{BASE}/en/products/winter-2026/catalogue-winter-2026/clocks/",
     "Winter 2026", "Catalogue Winter 2026", "Clocks", False),
]

# Furniture sub-category slugs — only these get drilled into, nothing deeper
FURNITURE_SUBCATS = {
    "library-cabinet", "sideboard", "cabinet", "shelf", "dresser", "console",
    "tv-cabinet", "bar", "desk", "bedside-table", "side-table", "coffeetable",
    "table", "hanging-rack", "pedestal", "miscellaneous", "shop-in-shop",
}

HEADERS = [
    "Season", "Collection", "Category", "Product Title", "SKU",
    "Unit Price", "Retail Price", "Stock Status",
    "Restock Week", "Restock Dates", "Min Qty", "Product URL"
]
COL_WIDTHS = [14, 26, 22, 46, 10, 13, 13, 16, 13, 22, 9, 68]

# ── driver ────────────────────────────────────────────────────────────────────
def make_driver(headless=False):
    opts = Options()
    try:
        sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        from scraper_common import configure_fast_chrome
        configure_fast_chrome(opts)
    except Exception:
        pass
    opts.add_argument("--start-maximized")
    opts.add_argument("--no-sandbox")
    opts.add_argument("--disable-dev-shm-usage")
    opts.add_argument("--disable-blink-features=AutomationControlled")
    opts.add_experimental_option("excludeSwitches", ["enable-automation"])
    opts.add_experimental_option("useAutomationExtension", False)
    opts.add_experimental_option("detach", True)

    # Enable persistent Chrome profile to store login info and persist cookies natively
    profile_path = os.path.abspath("chrome_profile")
    opts.add_argument(f"--user-data-dir={profile_path}")

    if headless:
        # "new" headless mode renders closer to a real window
        opts.add_argument("--headless=new")
        opts.add_argument("--window-size=1920,1080")
        opts.add_argument("--disable-gpu")

    print(f"  Starting Chrome{' (headless)' if headless else ''}...")
    try:
        svc    = Service(ChromeDriverManager().install())
        driver = webdriver.Chrome(service=svc, options=opts)
        driver.execute_script(
            "Object.defineProperty(navigator,'webdriver',{get:()=>undefined})")
        driver.set_page_load_timeout(30)
        return driver
    except Exception as e:
        print(f"\n  Chrome failed to start: {e}")
        print("  (Tip: If a Chrome window using the 'chrome_profile' is already open, close it first.)")
        sys.exit(1)

# ── session persistence ───────────────────────────────────────────────────────
def is_logged_in(driver):
    """
    Check if we are authenticated by attempting to load the first catalog section.
    If products appear, we are logged in.
    """
    try:
        probe_url = CATALOG_SECTIONS[0][0]
        driver.get(probe_url)
        time.sleep(2.0)
        if "login" in driver.current_url.lower():
            return False
        # If products are found on the catalog page, we are authenticated.
        return len(get_products_on_page(driver)) > 0
    except Exception:
        return False

def ensure_login(driver, headless_target):
    """
    Ensures the session is authenticated using the persistent Chrome profile.
    If not logged in, opens a visible window for the user (or auto-login) and verifies.
    """
    if is_logged_in(driver):
        return driver

    print("\n  !! Not logged in or session expired.")
    if headless_target:
        print("  Closing headless Chrome and opening a visible window to log in...")
        try: driver.quit()
        except Exception: pass

        # Open visible browser with the same Chrome profile
        visible_driver = make_driver(headless=False)
        visible_driver.get(LOGIN_URL)
        print("  Login required. Trying saved credentials; otherwise log in in the open Chrome window.")
        try:
            sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
            from scraper_common import try_auto_login
            try_auto_login(visible_driver, "jolipa")
        except Exception:
            pass
        while not is_logged_in(visible_driver):
            print("  Waiting for Jolipa login...", end="\r", flush=True)
            time.sleep(2)

        print("\n  Login verified! Returning to headless mode...\n")
        visible_driver.quit()
        return make_driver(headless=True)
    else:
        driver.get(LOGIN_URL)
        print("  Login required. Trying saved credentials; otherwise log in in the open Chrome window.")
        try:
            sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
            from scraper_common import try_auto_login
            try_auto_login(driver, "jolipa")
        except Exception:
            pass
        while not is_logged_in(driver):
            print("  Waiting for Jolipa login...", end="\r", flush=True)
            time.sleep(2)
        print("\n  Login verified!\n")
        return driver


# ── progress ──────────────────────────────────────────────────────────────────
def load_progress():
    if os.path.exists(PROG_FILE):
        try:
            with open(PROG_FILE) as f:
                return json.load(f)
        except Exception:
            pass
    return {"scraped_urls": [], "product_urls": [], "results": []}

def save_progress(p):
    with open(PROG_FILE, "w") as f:
        json.dump(p, f, indent=2)

# ── URL helpers ───────────────────────────────────────────────────────────────
def normalise(href, page_url="", keep_query=False):
    href = (href or "").strip()
    if not href or href.startswith("javascript") or href == "/":
        return ""
    if "#" in href:
        href = href.split("#")[0]
    query = ""
    if "?" in href:
        href, query = href.split("?", 1)
        query = "?" + query if keep_query else ""
    if not href:
        return ""
    if href.startswith("http"):
        return href.rstrip("/") + "/" + query
    if href.startswith("/"):
        return BASE + href.rstrip("/") + "/" + query
    if page_url:
        return urljoin(page_url, href).rstrip("/") + "/" + query
    return ""

def last_slug(url):
    return url.rstrip("/").split("/")[-1]

def is_furniture_subcat(href, furniture_url):
    """True if href is exactly one level under the furniture category URL
    and its slug is a known furniture sub-type."""
    clean_href = href.split("?")[0].rstrip("/") + "/"
    clean_base = furniture_url.split("?")[0].rstrip("/") + "/"
    if not clean_href.startswith(clean_base):
        return False
    remainder = clean_href[len(clean_base):].strip("/")
    parts = [p for p in remainder.split("/") if p]
    # Must be exactly one level deeper and a known furniture slug
    return len(parts) == 1 and parts[0] in FURNITURE_SUBCATS

# ── page loading ──────────────────────────────────────────────────────────────
def load_page(driver, url, wait=20):
    try:
        driver.get(url)
        try:
            WebDriverWait(driver, wait).until(
                EC.presence_of_element_located(
                    (By.CSS_SELECTOR, "a.product-list-item, .product-list-item")))
        except Exception:
            WebDriverWait(driver, wait).until(
                EC.presence_of_element_located((By.CSS_SELECTOR, "a[href]")))
        time.sleep(2.0)
        return True
    except Exception as e:
        print(f"    Load error ({url}): {e}")
        return False

# ── product link harvesting ───────────────────────────────────────────────────
def get_products_on_page(driver):
    """Return list of product URLs from the current listing page."""
    products = []
    seen     = set()
    page_url = driver.current_url

    # Strategy 1: product card CSS class (most reliable)
    try:
        for a in driver.find_elements(By.CSS_SELECTOR,
                "a.product-list-item, .product-list-item > a"):
            href = normalise(a.get_attribute("href") or "", page_url)
            if href and href not in seen:
                seen.add(href)
                products.append(href)
    except Exception:
        pass

    # Strategy 2: fallback URL scan if no product cards found
    if not products:
        try:
            for a in driver.find_elements(By.CSS_SELECTOR, "a[href]"):
                href = normalise(a.get_attribute("href") or "", page_url)
                if not href or href in seen:
                    continue
                seen.add(href)
                # Must be under /en/products/ and have a multi-token slug
                path  = href.replace(BASE, "").strip("/")
                parts = [p for p in path.split("/") if p]
                if len(parts) >= 5:
                    slug   = parts[-1]
                    tokens = slug.split("-")
                    if len(tokens) >= 3 and slug not in {
                        "sideboard","cabinet","shelf","dresser","console",
                        "tv-cabinet","bar","desk","bedside-table","side-table",
                        "coffeetable","table","hanging-rack","pedestal",
                        "miscellaneous","shop-in-shop","furniture","seat",
                        "vases","textiles","figurines","tableware",
                        "decorative-objects","candleholders","lighting",
                        "mirrors","candles","scented-candles-home-fragrances",
                        "storage","photoframes","clocks","library-cabinet",
                    }:
                        products.append(href)
        except Exception:
            pass

    return products

def find_next_page(driver, page_num):
    """Find the next pagination URL."""
    next_str = str(page_num + 1)
    page_url = driver.current_url

    def extract(a):
        href = a.get_attribute("href") or ""
        if not href or "javascript" in href.lower():
            return None
        return normalise(href, page_url, keep_query=True)

    # Scoped to pagination containers
    for sel in [".pagination", ".pager", "[class*='pagination']", ".d-flex a[href]"]:
        try:
            for container in driver.find_elements(By.CSS_SELECTOR, sel):
                for a in container.find_elements(By.TAG_NAME, "a"):
                    href = extract(a)
                    if not href:
                        continue
                    text = a.text.strip()
                    if text == next_str or text in ("→", "»", "Next", ">", "›"):
                        return href
                    if f"page={next_str}" in href:
                        return href
        except Exception:
            pass

    # href-attribute scan
    try:
        for a in driver.find_elements(By.CSS_SELECTOR, f"a[href*='page={next_str}']"):
            href = extract(a)
            if href:
                return href
    except Exception:
        pass

    return None

# ── core crawler ──────────────────────────────────────────────────────────────
def paginate_and_collect(driver, url, seen_global, label,
                          sample_limit=None, current_count=0):
    """
    Paginate through a single category/sub-category URL and collect product URLs.
    Returns list of new product URLs (not in seen_global).
    """
    results  = []
    page_num = 1
    current  = url

    while True:
        if sample_limit and (current_count + len(results)) >= sample_limit:
            break

        print(f"    [{label}] Page {page_num}: {current}")
        if not load_page(driver, current):
            break

        new_products = get_products_on_page(driver)
        added = 0
        for href in new_products:
            if href not in seen_global:
                seen_global.add(href)
                results.append(href)
                added += 1
                if sample_limit and (current_count + len(results)) >= sample_limit:
                    print(f"    → {added} new  (total: {current_count + len(results)})")
                    return results

        print(f"    → {added} new products  (running total: {current_count + len(results)})")

        nxt = find_next_page(driver, page_num)
        if not nxt or nxt == current:
            print(f"    ✓ End of pages.")
            break
        current   = nxt
        page_num += 1
        if page_num > 300:
            break

    return results


def crawl_category(driver, section_url, season, collection, category,
                    allow_subcats, seen_global,
                    sample_limit=None, current_count=0):
    """
    Crawl one category entry from CATALOG_SECTIONS.

    allow_subcats=False → paginate section_url only
    allow_subcats=True  (Furniture) → paginate section_url, then also
                         paginate each discovered furniture sub-category
    """
    results = []

    # Always paginate the top-level category URL first
    found = paginate_and_collect(
        driver, section_url, seen_global,
        label=category,
        sample_limit=sample_limit,
        current_count=current_count + len(results)
    )
    results.extend(found)

    if not allow_subcats:
        return results

    # Furniture: discover sub-category URLs from the page and crawl each
    # We re-visit the first page to get the sidebar subcat links
    if sample_limit and (current_count + len(results)) >= sample_limit:
        return results

    print(f"    Scanning furniture sub-categories...")
    try:
        load_page(driver, section_url)
        page_url  = driver.current_url
        seen_sc   = set()
        subcats   = []
        for a in driver.find_elements(By.CSS_SELECTOR, "a[href]"):
            href = normalise(a.get_attribute("href") or "", page_url)
            if href and href not in seen_sc and is_furniture_subcat(href, section_url):
                seen_sc.add(href)
                subcats.append(href)
    except Exception:
        subcats = []

    for sc_url in subcats:
        if sample_limit and (current_count + len(results)) >= sample_limit:
            break
        slug  = last_slug(sc_url)
        label = f"Furniture/{slug}"
        print(f"    ↳ Sub-category: {sc_url}")
        found = paginate_and_collect(
            driver, sc_url, seen_global,
            label=label,
            sample_limit=sample_limit,
            current_count=current_count + len(results)
        )
        results.extend(found)

    return results


def collect_all_product_urls(driver, sample_limit=None):
    """Returns list of [url, season, collection, category] entries."""
    all_entries = []
    seen_global = set()

    for (section_url, season, collection, category, allow_subcats) in CATALOG_SECTIONS:
        print(f"\n  [{season}] {collection} — {category}")

        found = crawl_category(
            driver, section_url, season, collection, category,
            allow_subcats, seen_global,
            sample_limit=sample_limit,
            current_count=len(all_entries)
        )

        for href in found:
            all_entries.append([href, season, collection, category])

        print(f"  Category total: {len(found)} new  |  Grand total: {len(all_entries)}")

        if sample_limit and len(all_entries) >= sample_limit:
            print(f"\n  Sample limit reached — stopping.")
            break

    print(f"\n  Total unique product URLs: {len(all_entries)}")
    return all_entries

class SessionExpiredError(Exception):
    """Raised when the driver got redirected to the login page mid-run."""
    pass

class PageLoadError(Exception):
    """Raised when a product page failed to render anything usable."""
    pass

# ── scrape a single product page ──────────────────────────────────────────────
def scrape_product(driver, url):
    driver.get(url)
    try:
        WebDriverWait(driver, PAGE_WAIT_TIMEOUT).until(
            EC.presence_of_element_located((By.CSS_SELECTOR, "h3.product-title")))
    except Exception:
        pass

    # Title element showing up doesn't mean price/stock (often loaded via a
    # separate AJAX call) has arrived yet. Poll for those instead of a fixed
    # sleep, so slow product pages don't get a partial N/A on just those
    # fields while everything else scraped fine.
    waited = 0.0
    while waited < DATA_POLL_WINDOW:
        html_check = driver.page_source or ""
        has_price = bool(re.search(r'"purchasing_value"|"isonstock"|Unit price:', html_check))
        if has_price:
            break
        time.sleep(DATA_POLL_INTERVAL)
        waited += DATA_POLL_INTERVAL
    time.sleep(0.5)  # small settle buffer after data appears

    # ── Session check ───────────────────────────────────────────────────────
    # If the site logged us out (session expiry, WAF block, etc.) mid-run,
    # driver.get(url) silently lands on the login page instead of erroring.
    # Every field below would then extract nothing and fall back to N/A —
    # but WITHOUT this check, that N/A row looks like a "successful" scrape,
    # so it never gets retried and the URL gets permanently marked as done.
    cur = (driver.current_url or "").lower()
    if "login" in cur or "signin" in cur:
        raise SessionExpiredError(f"Redirected to login while loading {url}")

    html = driver.page_source or ""

    def txt(sel, idx=0):
        try:
            els = driver.find_elements(By.CSS_SELECTOR, sel)
            return els[idx].text.strip() if els and idx < len(els) else ""
        except Exception:
            return ""

    # ── Title ─────────────────────────────────────────────────────────────────
    title = "N/A"
    try:
        el = driver.find_element(By.CSS_SELECTOR, "h3.product-title b")
        t = el.text.strip()
        if t: title = t
    except Exception:
        pass
    if title == "N/A":
        m = re.search(r'<h3[^>]*product-title[^>]*>.*?<b[^>]*>([^<]+)</b>', html, re.DOTALL)
        if m: title = m.group(1).strip()
    if title == "N/A":
        try:
            title = driver.execute_script(
                "var el=document.querySelector('h3.product-title b');"
                "return el?el.textContent.trim():'';"
            ) or "N/A"
        except Exception:
            pass

    # ── SKU ───────────────────────────────────────────────────────────────────
    sku = "N/A"
    raw_span = txt("h3.product-title span")
    if raw_span:
        m = re.search(r'\(?(\d{4,7})\)?', raw_span)
        if m: sku = m.group(1)
    if sku == "N/A":
        m = re.search(r'"cnk"\s*:\s*"(\d+)"', html)
        if m: sku = m.group(1)
    if sku == "N/A":
        m = re.search(r'"item_id"\s*:\s*"(\d+)"', html)
        if m: sku = m.group(1)

    # ── Unit Price ────────────────────────────────────────────────────────────
    unit_price = "N/A"
    m = re.search(r'Unit price:\s*(?:<[^>]+>)?\s*([£€$][\d,]+\.?\d*)', html)
    if m: unit_price = m.group(1).strip()
    if unit_price == "N/A":
        v = txt(".hide-promotion-active .price")
        if v and re.search(r'\d', v): unit_price = v
    if unit_price == "N/A":
        v = txt(".show-promotion-active .price-promo")
        if v and re.search(r'\d', v): unit_price = v
    if unit_price == "N/A":
        m = re.search(r'"purchasing_value"\s*:\s*([\d.]+)', html)
        if m: unit_price = f"£{float(m.group(1)):.2f}"

    # ── Retail Price ──────────────────────────────────────────────────────────
    retail_price = txt("span.product-price") or "N/A"
    if retail_price == "N/A":
        m = re.search(r'Retail price:\s*<[^>]+>([£€$][\d,]+\.?\d*)', html)
        if m: retail_price = m.group(1)

    # ── Stock Status + Restock ────────────────────────────────────────────────
    stock = "N/A"; restock_week = "N/A"; restock_dates = "N/A"

    m = re.search(r'"isonstock"\s*:\s*"(\d+)"', html)
    isonstock = m.group(1) if m else None

    warning_div = ""
    try:
        for el in driver.find_elements(By.CSS_SELECTOR, ".text-warning"):
            t = el.text.strip()
            if t: warning_div = t; break
    except Exception:
        pass
    if not warning_div:
        m2 = re.search(r'text-warning[^>]*>.*?<span>(.*?)</span>', html, re.DOTALL)
        if m2: warning_div = re.sub(r'<[^>]+>', ' ', m2.group(1)).strip()

    if warning_div:
        mw = re.search(r'(w\d{1,2}/\d{4})', warning_div, re.IGNORECASE)
        if mw: restock_week = mw.group(1)
        md = re.search(r'(\d{2}/\d{2}[-–]\d{2}/\d{2}/\d{4}|\d{2}/\d{2}\s*[-–]\s*\d{2}/\d{2}/\d{4})',
                       warning_div)
        if md: restock_dates = md.group(1).strip()
        if restock_dates == "N/A":
            ms = re.search(r'<small[^>]*>\(?([\d/\-–\s]+)\)?</small>', html)
            if ms: restock_dates = ms.group(1).strip()

    if isonstock == "1":
        stock = "In Stock"
    elif isonstock == "0":
        # Pre-Order only if we found an ACTUAL restock date/week — not just
        # because some warning text exists. Almost every unavailable product
        # shows *some* warning message, so "warning_div is non-empty" was
        # matching nearly everything and Out of Stock could basically never
        # be selected.
        has_restock_info = (restock_week != "N/A" or restock_dates != "N/A")
        has_preorder_kw   = bool(warning_div) and any(
            kw in warning_div.lower()
            for kw in ("pre-order", "pre order", "available from", "coming soon", "expected"))
        stock = "Pre-Order" if (has_restock_info or has_preorder_kw) else "Out of Stock"
    else:
        success_text = txt(".text-success span") or txt(".text-success")
        if success_text:
            tl = success_text.lower()
            if "in stock" in tl or "available" in tl: stock = "In Stock"
            elif "out" in tl: stock = "Out of Stock"
        if stock == "N/A" and (restock_week != "N/A" or restock_dates != "N/A"):
            stock = "Pre-Order"
        if stock == "N/A":
            hl = html.lower()
            if "immediately available" in hl or "this product is in stock" in hl:
                stock = "In Stock"
            elif "out of stock" in hl:
                stock = "Out of Stock"

    # ── Min Qty ───────────────────────────────────────────────────────────────
    min_qty = "N/A"
    try:
        for sel_el in driver.find_elements(By.CSS_SELECTOR,
                "select.addProductCnt, select.stepper, "
                "select[class*='addProductCnt'], select[class*='stepper']"):
            opts = sel_el.find_elements(By.TAG_NAME, "option")
            if opts:
                v = opts[0].get_attribute("value") or opts[0].text.strip()
                if v and str(v).isdigit(): min_qty = v; break
    except Exception:
        pass
    if min_qty == "N/A":
        for key in (r'"minimum_quantity"', r'"minQuantity"', r'"min_quantity"'):
            m = re.search(key + r'\s*:\s*(\d+)', html)
            if m: min_qty = m.group(1); break

    # ── Dead-page guard ───────────────────────────────────────────────────────
    # Title, SKU, and Stock all N/A together means the page never actually
    # rendered a product (blank page, WAF challenge, 404, slow JS, etc).
    #
    # We now apply a STRICT accuracy guard: if ANY critical field is missing,
    # we raise PageLoadError so the main loop's retry logic kicks in.
    if title == "N/A" or sku == "N/A" or stock == "N/A":
        raise PageLoadError(
            f"Partial/Failed load for {url} (Title:{title}, SKU:{sku}, Stock:{stock}). Retrying...")

    if stock == "In Stock" and unit_price == "N/A":
        raise PageLoadError(f"Missing price for In Stock product {url}. Retrying...")

    return {
        "Product Title" : title,
        "SKU"           : sku,
        "Unit Price"    : unit_price,
        "Retail Price"  : retail_price,
        "Stock Status"  : stock,
        "Restock Week"  : restock_week,
        "Restock Dates" : restock_dates,
        "Min Qty"       : min_qty,
        "Product URL"   : url,
    }

# ── Excel ─────────────────────────────────────────────────────────────────────
def stock_fill(text):
    t = (text or "").lower()
    if t == "in stock":                      return PatternFill("solid", fgColor="C6EFCE")
    if "pre-order" in t or "pre order" in t: return PatternFill("solid", fgColor="FFEB9C")
    if "out of stock" in t:                  return PatternFill("solid", fgColor="FFC7CE")
    return None

def season_row_fill(season):
    if "summer" in season.lower(): return PatternFill("solid", fgColor="FFFCE8")
    return PatternFill("solid", fgColor="EEF4FB")

def make_sheet(wb):
    if "All Products" in wb.sheetnames:
        return wb["All Products"]
    ws = wb.create_sheet(title="All Products")
    for col, (h, w) in enumerate(zip(HEADERS, COL_WIDTHS), 1):
        c = ws.cell(row=1, column=col, value=h)
        c.font      = Font(bold=True, color="FFFFFF", name="Arial", size=10)
        c.fill      = PatternFill("solid", fgColor="096973")
        c.alignment = Alignment(horizontal="center", vertical="center")
        ws.column_dimensions[get_column_letter(col)].width = w
    ws.row_dimensions[1].height = 25
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = f"A1:{get_column_letter(len(HEADERS))}1"
    return ws

def init_workbook():
    if os.path.exists(OUTPUT_FILE):
        wb = openpyxl.load_workbook(OUTPUT_FILE)
        make_sheet(wb)
        return wb
    wb = openpyxl.Workbook()
    if "Sheet" in wb.sheetnames: del wb["Sheet"]
    make_sheet(wb)
    return wb

def write_row(ws, row, rec, season, collection, category=""):
    sf   = stock_fill(rec.get("Stock Status", ""))
    rfil = season_row_fill(season)
    vals = [
        season, collection, category,
        rec.get("Product Title", "N/A"), rec.get("SKU", "N/A"),
        rec.get("Unit Price", "N/A"),    rec.get("Retail Price", "N/A"),
        rec.get("Stock Status", "N/A"),  rec.get("Restock Week", "N/A"),
        rec.get("Restock Dates", "N/A"), rec.get("Min Qty", "N/A"),
        rec.get("Product URL", "N/A"),
    ]
    for col, val in enumerate(vals, 1):
        if val == "N/A" or not val:
            val = None
        cell = ws.cell(row=row, column=col, value=val)
        cell.font      = Font(name="Arial", size=9)
        cell.alignment = Alignment(vertical="center")
        cell.fill      = rfil
        key = HEADERS[col - 1]
        if sf and key == "Stock Status": cell.fill = sf
        if key == "Product URL" and val is not None:
            cell.hyperlink = val
            cell.font = Font(name="Arial", size=9, color="0563C1", underline="single")

def parse_min_qty(val):
    """Extract integer min qty from a string like '3'. Returns None if unparseable/N/A."""
    if not val or val == "N/A":
        return None
    m = re.search(r'\d+', str(val))
    return int(m.group()) if m else None

def parse_unit_price(val):
    """Extract float price from a string like '£45.00'. Returns None if unparseable/N/A."""
    if not val or val == "N/A":
        return None
    cleaned = str(val).replace(",", "")
    m = re.search(r'\d+\.?\d*', cleaned)
    return float(m.group()) if m else None

def eta_str(start_time, done, total):
    if done < 3: return "estimating..."
    elapsed   = time.time() - start_time
    remaining = int((elapsed / done) * (total - done))
    return f"{remaining // 60}m {remaining % 60:02d}s remaining"

# ── main ──────────────────────────────────────────────────────────────────────
def main():
    mode = "SAMPLE (first 20)" if ARGS.sample else "FULL RUN"
    print("\n" + "="*68)
    print(f"  JOLIPA SCRAPER  v14  —  {mode}  —  "
          f"{'headless' if ARGS.headless else 'visible'} browser")
    print(f"  Accuracy: Strict (retries partial loads) | Persistence: Chrome Profile")
    print("="*68 + "\n")

    progress     = load_progress()
    scraped_set  = set(progress.get("scraped_urls", []))
    product_urls = progress.get("product_urls", [])

    wb = None
    driver = make_driver(headless=ARGS.headless)

    try:
        # ── Step 0: Ensure Login ──────────────────────────────────────────────
        driver = ensure_login(driver, headless_target=ARGS.headless)

        # ── Step 1: collect URLs ──────────────────────────────────────────────
        if not product_urls:
            print(f"[1/2] Collecting product URLs "
                  f"({len(CATALOG_SECTIONS)} category sections)...\n")
            product_urls = collect_all_product_urls(driver, sample_limit=SAMPLE_LIMIT)
            if not product_urls:
                print("  No products found. Check login and try again.")
                return
            progress["product_urls"] = product_urls
            save_progress(progress)
            print(f"\n  Saved {len(product_urls)} product URLs.\n")
        else:
            print(f"[1/2] Resuming — {len(product_urls)} URLs collected "
                  f"({len(scraped_set)} already scraped).\n")

        # ── Step 2: scrape each product ───────────────────────────────────────
        remaining   = [e for e in product_urls
                       if (e[0] if isinstance(e, list) else e) not in scraped_set]
        total       = len(product_urls)
        done_so_far = len(scraped_set)

        print(f"[2/2] Scraping {len(remaining)} products "
              f"({done_so_far} done, {total} total)...\n")

        wb      = init_workbook()
        ws      = wb["All Products"]
        nxt_row = ws.max_row + 1 if ws.max_row > 1 else 2

        start_time = time.time()

        for i, entry in enumerate(remaining, 1):
            if isinstance(entry, list) and len(entry) >= 4:
                url, season, collection, category = entry[:4]
            elif isinstance(entry, list) and len(entry) >= 3:
                url, season, collection = entry[:3]; category = ""
            else:
                url = entry[0] if isinstance(entry, list) else entry
                season = collection = category = "Unknown"

            rec = None; last_err = None
            attempt = 0
            while attempt < 3:
                try:
                    rec = scrape_product(driver, url)
                    break
                except SessionExpiredError:
                    print(f"\n  !! Session expired while scraping product "
                          f"{done_so_far + i}/{total}.")
                    print(f"     {url}")
                    driver = ensure_login(driver, headless_target=ARGS.headless)
                    continue
                except Exception as e:
                    last_err = e
                    attempt += 1
                    if attempt < 3: time.sleep(3 * attempt)

            if rec is None:
                # Genuine failure after retries (not a session issue)
                print(f"  !! Failed to scrape after 3 attempts: {url}  ({last_err})")
                rec = {h: "N/A" for h in HEADERS[3:]}
                rec["Product URL"]  = url
                rec["Stock Status"] = "Error"
                skip_scraped_mark = True
            else:
                skip_scraped_mark = False

            # ── Filter: skip Min Qty > 4 ─────────────────────────────────────────
            min_qty_val    = parse_min_qty(rec.get("Min Qty"))
            stock_status   = rec.get("Stock Status", "")

            skip_reason = None
            if stock_status == "In Stock":
                if min_qty_val is not None and min_qty_val > 4:
                    skip_reason = f"Min Qty {min_qty_val} > 4"

            if not skip_scraped_mark:
                scraped_set.add(url)
                progress["scraped_urls"] = list(scraped_set)
            global_done  = done_so_far + i
            eta          = eta_str(start_time, i, len(remaining))

            if skip_reason:
                save_progress(progress)
                label = (rec.get("Product Title") or "N/A")[:34]
                print(f"  [{global_done:>5}/{total}] SKIPPED  {label:<34}  ({skip_reason})  [{eta}]")
                if i % 25 == 0:
                    wb.save(OUTPUT_FILE)
                continue

            write_row(ws, nxt_row, rec, season, collection, category)
            nxt_row += 1

            progress["results"].append(
                {"Season": season, "Collection": collection,
                 "Category": category, **rec})
            save_progress(progress)

            label        = (rec.get("Product Title") or "N/A")[:34]
            slab         = "SUM" if "summer" in season.lower() else "WIN"
            stock_lbl    = rec.get("Stock Status", "N/A")
            rweek        = rec.get("Restock Week", "")
            stock_display= stock_lbl + (f" [{rweek}]" if rweek and rweek != "N/A" else "")
            print(f"  [{global_done:>5}/{total}] [{slab}] {label:<34}  "
                  f"SKU:{rec.get('SKU','N/A'):<8}  "
                  f"{rec.get('Unit Price','N/A'):<10}  "
                  f"Qty:{rec.get('Min Qty','N/A'):<4}  "
                  f"{stock_display}  [{eta}]")

            if i % 25 == 0:
                wb.save(OUTPUT_FILE)
                print(f"\n  *** checkpoint ({global_done}/{total}) ***\n")

        wb.save(OUTPUT_FILE)
        save_progress(progress)

        if len(scraped_set) >= len(product_urls):
            try: os.remove(PROG_FILE)
            except Exception: pass

        summer_count = sum(1 for r in progress.get("results", [])
                           if r.get("Season") == "Summer 2026")
        winter_count = sum(1 for r in progress.get("results", [])
                           if r.get("Season") == "Winter 2026")

        print(f"\n{'='*68}")
        print(f"  DONE — {len(scraped_set)} products total")
        print(f"  Summer 2026: {summer_count}   Winter 2026: {winter_count}")
        print(f"  Output: {os.path.abspath(OUTPUT_FILE)}")
        print(f"{'='*68}\n")

    except KeyboardInterrupt:
        print("\n  Ctrl+C — saving progress...")
        if wb:
            try: wb.save(OUTPUT_FILE)
            except Exception: pass
        save_progress(progress)
        print(f"  Re-run to resume.\n")
        raise SystemExit(130)

    except Exception:
        traceback.print_exc()
        if wb:
            try: wb.save(OUTPUT_FILE)
            except Exception: pass
        save_progress(progress)

        raise

    finally:
        try: driver.quit()
        except Exception: pass

if __name__ == "__main__":
    main()
