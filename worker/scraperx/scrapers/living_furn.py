"""
livingfurn_scraper.py
======================
Scrapes product data from https://www.livingfurn.nl/en/ across all
configured categories.

FEATURES
--------
- Auto-detects login (no Enter key needed).
- Paginates through every page of each category to get all products.
- Checkpoint/resume system: re-run after any crash to continue.
- Deduplicates by SKU.
- Exports livingfurn.xlsx (colour-coded) and livingfurn.json after every category.
- --sample N flag for quick test runs.

REQUIREMENTS
------------
  pip install selenium openpyxl

USAGE
-----
  python livingfurn_scraper.py
  python livingfurn_scraper.py --sample 20
"""

import json
import os
import re
import signal
import sys
import time
import urllib.parse
from datetime import datetime

import openpyxl
from openpyxl.styles import PatternFill, Font, Alignment, Border, Side
from openpyxl.utils import get_column_letter

from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC
from selenium.common.exceptions import (
    TimeoutException,
    WebDriverException,
    InvalidSessionIdException,
)


# --------------------------------------------------------------------------- #
# CONFIG
# --------------------------------------------------------------------------- #

LOGIN_URL = "https://www.livingfurn.nl/en/customer/account/login/"

CHECKPOINT_FILE = ".scraper_checkpoint.json"
XLSX_FILE       = os.environ.get("SCRAPER_OUTPUT_FILE", "living_furn.xlsx")
JSON_FILE       = os.environ.get("SCRAPER_JSON_OUTPUT_FILE", "living_furn.json")

PAGE_LOAD_TIMEOUT    = 30
ELEMENT_WAIT_TIMEOUT = 15
MAX_RETRIES          = 3
RETRY_BACKOFF        = 5

SAMPLE_LIMIT = 0

CATEGORIES = {
    "Cabinets":               "https://www.livingfurn.nl/en/categories/cabinets/cabinets",
    "Sideboards":             "https://www.livingfurn.nl/en/categories/cabinets/sideboards",
    "TV sideboards":          "https://www.livingfurn.nl/en/categories/cabinets/tv-cabinets",
    "Floating TV sideboards": "https://www.livingfurn.nl/en/categories/cabinets/zwevende-tv-meubelen",
    "Bookcases":              "https://www.livingfurn.nl/en/categories/cabinets/bookcases",
    "Drawer cabinets":        "https://www.livingfurn.nl/en/categories/cabinets/drawers",
    "Display cabinets":       "https://www.livingfurn.nl/en/categories/cabinets/display-cabinets",

    "Coffee tables":          "https://www.livingfurn.nl/en/categories/tables/coffee-tables",
    "Accent tables":          "https://www.livingfurn.nl/en/categories/tables/coffeetables",
    "Dining tables":          "https://www.livingfurn.nl/en/categories/tables/dining-tables",
    "Side tables":            "https://www.livingfurn.nl/en/categories/tables/side-tables",
    "Bar tables":             "https://www.livingfurn.nl/en/categories/tables/bartables",
    "Desks":                  "https://www.livingfurn.nl/en/categories/tables/bureaus",
    "Bases":                  "https://www.livingfurn.nl/en/categories/tables/bases",

    "Dining chairs":          "https://www.livingfurn.nl/en/categories/seating-furniture/dining-chairs",
    "Bar stools":             "https://www.livingfurn.nl/en/categories/seating-furniture/barstools",
    "Benches":                "https://www.livingfurn.nl/en/categories/seating-furniture/benches",
    "Stools":                 "https://www.livingfurn.nl/en/categories/seating-furniture/hockers",
    "Armchairs":              "https://www.livingfurn.nl/en/categories/seating-furniture/armchairs",

    "Garden tables":          "https://www.livingfurn.nl/en/categories/garden-furniture/garden-tables",
    "Garden benches":         "https://www.livingfurn.nl/en/categories/garden-furniture/garden-benches",
    "Garden chairs":          "https://www.livingfurn.nl/en/categories/garden-furniture/garden-chairs",
    "Sunbeds":                "https://www.livingfurn.nl/en/categories/garden-furniture/sunbeds",
    "Garden sets":            "https://www.livingfurn.nl/en/categories/garden-furniture/tuinsets",

    "Decorative accessories": "https://www.livingfurn.nl/en/categories/accessories/decoratie",
    "Coat racks":             "https://www.livingfurn.nl/en/categories/accessories/coat-racks",
    "Mirrors":                "https://www.livingfurn.nl/en/categories/accessories/mirrors",
    "Rugs":                   "https://www.livingfurn.nl/en/categories/accessories/carpets",
    "Lighting":               "https://www.livingfurn.nl/en/catalog/category/view/s/lighting/id/120/",
    "Wall shelves":           "https://www.livingfurn.nl/en/categories/accessories/wandplanken",
}

FIELDNAMES = ["category", "title", "sku", "stock_status", "qty",
              "price", "suggested_retail_price", "url"]

HEADERS = ["Category", "Title", "SKU", "Stock Status", "Qty",
           "Price", "Suggested Retail Price", "URL"]

# Colour fills
FILL_HEADER      = PatternFill("solid", fgColor="1F2D3D")   # dark navy header
FILL_IN_STOCK    = PatternFill("solid", fgColor="D6F0D6")   # light green
FILL_IN_WEEK     = PatternFill("solid", fgColor="FFF0CC")   # light orange
FILL_OUT_STOCK   = PatternFill("solid", fgColor="FFD6D6")   # light red

FONT_HEADER      = Font(bold=True, color="FFFFFF", size=11)
FONT_SKU         = Font(color="B8860B", bold=True)          # golden
FONT_NORMAL      = Font(size=10)

THIN_BORDER = Border(
    left=Side(style="thin", color="DDDDDD"),
    right=Side(style="thin", color="DDDDDD"),
    top=Side(style="thin", color="DDDDDD"),
    bottom=Side(style="thin", color="DDDDDD"),
)


# --------------------------------------------------------------------------- #
# LOGGING
# --------------------------------------------------------------------------- #

def log_info(msg):       print(f"[INFO]  {msg}")
def log_section(msg):    print(f"\n--- {msg} ---")
def log_success(msg):    print(f"[OK]    {msg}")
def log_warning(msg):    print(f"[WARN]  {msg}")
def log_error(msg):      print(f"[ERROR] {msg}")
def log_checkpoint(msg): print(f"[SAVED] {msg}")


# --------------------------------------------------------------------------- #
# CHECKPOINT
# --------------------------------------------------------------------------- #

def load_checkpoint():
    if os.path.exists(CHECKPOINT_FILE):
        try:
            with open(CHECKPOINT_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
            log_checkpoint(
                f"Loaded checkpoint: {len(data.get('products', {}))} products, "
                f"{len(data.get('completed_categories', []))} categories done."
            )
            return data
        except (json.JSONDecodeError, OSError) as e:
            log_warning(f"Could not read checkpoint ({e}). Starting fresh.")
    return {"completed_categories": [], "products": {},
            "current_category": None, "last_updated": None}


def save_checkpoint(state):
    state["last_updated"] = datetime.now().isoformat(timespec="seconds")
    tmp = CHECKPOINT_FILE + ".tmp"
    try:
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(state, f, indent=2, ensure_ascii=False)
        os.replace(tmp, CHECKPOINT_FILE)
        log_checkpoint(
            f"Checkpoint saved: {len(state['products'])} products, "
            f"{len(state['completed_categories'])} categories complete."
        )
    except OSError as e:
        log_error(f"Failed to save checkpoint: {e}")


# --------------------------------------------------------------------------- #
# EXPORT — XLSX + JSON
# --------------------------------------------------------------------------- #

def row_fill(stock_status):
    s = (stock_status or "").lower()
    if "out of stock" in s or "sold out" in s:
        return FILL_OUT_STOCK
    if "in stock in week" in s or "week" in s:
        return FILL_IN_WEEK
    if "in stock" in s:
        return FILL_IN_STOCK
    return None


def export_products(state):
    products = list(state["products"].values())

    # --- JSON ---
    try:
        with open(JSON_FILE, "w", encoding="utf-8") as f:
            json.dump(products, f, indent=2, ensure_ascii=False)
    except OSError as e:
        log_error(f"Failed to write {JSON_FILE}: {e}")

    # --- XLSX ---
    try:
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = "Products"

        # Header row
        for col_idx, header in enumerate(HEADERS, start=1):
            cell = ws.cell(row=1, column=col_idx, value=header)
            cell.fill = FILL_HEADER
            cell.font = FONT_HEADER
            cell.alignment = Alignment(horizontal="center", vertical="center")
            cell.border = THIN_BORDER
        ws.row_dimensions[1].height = 22

        # Data rows
        for row_idx, p in enumerate(products, start=2):
            values = [p.get(k, "") for k in FIELDNAMES]
            fill = row_fill(p.get("stock_status", ""))

            for col_idx, value in enumerate(values, start=1):
                cell = ws.cell(row=row_idx, column=col_idx, value=value)
                cell.border = THIN_BORDER
                cell.alignment = Alignment(vertical="center", wrap_text=False)

                # SKU column (col 3) — golden font
                if col_idx == 3:
                    cell.font = FONT_SKU
                else:
                    cell.font = FONT_NORMAL

                # Row colour by stock status
                if fill:
                    cell.fill = fill

        # Column widths
        col_widths = [18, 35, 12, 22, 6, 12, 22, 55]
        for i, width in enumerate(col_widths, start=1):
            ws.column_dimensions[get_column_letter(i)].width = width

        # Freeze header row
        ws.freeze_panes = "A2"

        # Auto-filter
        ws.auto_filter.ref = ws.dimensions

        wb.save(XLSX_FILE)
    except Exception as e:
        log_error(f"Failed to write {XLSX_FILE}: {e}")


# --------------------------------------------------------------------------- #
# BROWSER
# --------------------------------------------------------------------------- #

def create_driver():
    opts = Options()
    try:
        sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        from scraper_common import configure_fast_chrome
        configure_fast_chrome(opts)
    except Exception:
        pass
    opts.add_argument("--start-maximized")
    opts.add_argument("--disable-blink-features=AutomationControlled")
    opts.add_argument("--no-sandbox")
    opts.add_argument("--disable-dev-shm-usage")
    opts.add_argument(
        "user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    )
    opts.add_experimental_option("excludeSwitches", ["enable-automation"])
    opts.add_experimental_option("useAutomationExtension", False)
    opts.add_experimental_option("detach", True)
    driver = webdriver.Chrome(options=opts)
    driver.set_page_load_timeout(PAGE_LOAD_TIMEOUT)
    try:
        driver.execute_script(
            "Object.defineProperty(navigator,'webdriver',{get:()=>undefined})"
        )
    except Exception:
        pass
    return driver


# --------------------------------------------------------------------------- #
# LOGIN
# --------------------------------------------------------------------------- #

def is_logged_in(driver):
    try:
        url = (driver.current_url or "").lower()
    except WebDriverException:
        return False
    if "customer/account/login" in url:
        return False
    try:
        src = (driver.page_source or "").lower()
        if any(s in src for s in ("uitloggen", "logout", "log out",
                                   "customer/account/logout",
                                   "customer-welcome", "mijn account")):
            return True
        if any(s in src for s in ("please log in", "sign in",
                                   'id="login-form"', 'name="login[username]"')):
            return False
        return True
    except WebDriverException:
        return False


def wait_for_login(driver, prompt="LOG IN inside the Chrome window."):
    log_section("LOGIN")
    log_info(f"Opening login page: {LOGIN_URL}")
    try:
        driver.get(LOGIN_URL)
        try:
            sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
            from scraper_common import try_auto_login
            if try_auto_login(driver, "living_furn"):
                log_info("Saved credentials submitted automatically.")
        except Exception:
            pass
    except TimeoutException:
        log_warning("Login page slow to load.")
    print()
    print("=" * 64)
    print(f"  {prompt}")
    print("  The script will continue automatically once login is detected.")
    print("=" * 64)
    print()
    dots = 0
    while True:
        time.sleep(2)
        try:
            if is_logged_in(driver):
                break
        except WebDriverException:
            pass
        dots = (dots + 1) % 4
        print(f"\r  Waiting for login{'.' * dots}   ", end="", flush=True)
    print()
    log_success("Login detected — continuing.")


def ensure_logged_in(driver):
    if not is_logged_in(driver):
        log_warning("Session expired — please log in again.")
        try:
            driver.get(LOGIN_URL)
        except WebDriverException:
            pass
        wait_for_login(driver, prompt="SESSION EXPIRED — please log in again.")


# --------------------------------------------------------------------------- #
# NAVIGATION
# --------------------------------------------------------------------------- #

def safe_get(driver, url, what="page"):
    for attempt in range(1, MAX_RETRIES + 1):
        try:
            driver.get(url)
            WebDriverWait(driver, ELEMENT_WAIT_TIMEOUT).until(
                EC.presence_of_element_located((By.TAG_NAME, "body"))
            )
            return True
        except TimeoutException:
            log_warning(f"Timeout loading {what} — attempt {attempt}/{MAX_RETRIES}")
        except (WebDriverException, InvalidSessionIdException) as e:
            log_error(f"Browser error loading {what} — attempt {attempt}/{MAX_RETRIES}: {e}")
        if attempt < MAX_RETRIES:
            time.sleep(RETRY_BACKOFF * attempt)
    log_error(f"Giving up on {what} after {MAX_RETRIES} attempts: {url}")
    return False


def build_page_url(base_url, page):
    """Return the URL for a given page number with 48 products per page."""
    parsed = urllib.parse.urlparse(base_url)
    qs = dict(urllib.parse.parse_qsl(parsed.query))
    qs["product_list_limit"] = "48"
    if page > 1:
        qs["p"] = str(page)
    elif "p" in qs:
        del qs["p"]
    return urllib.parse.urlunparse(parsed._replace(query=urllib.parse.urlencode(qs)))


# --------------------------------------------------------------------------- #
# TILE SCRAPING
# --------------------------------------------------------------------------- #

def dismiss_cookie_banner(driver):
    try:
        btn = driver.find_element(By.XPATH, "//button[contains(text(), 'Allow Cookies')]")
        btn.click()
        time.sleep(0.5)
    except Exception:
        pass


def scrape_tiles(driver, category_name):
    dismiss_cookie_banner(driver)
    time.sleep(3)

    try:
        tiles = driver.find_elements(By.CSS_SELECTOR, "a.group")
    except WebDriverException as e:
        log_error(f"Could not find tiles: {e}")
        return []

    if not tiles:
        return []

    products = []
    for tile in tiles:
        try:
            text = tile.text
            url  = tile.get_attribute("href") or ""

            if not text.strip():
                continue

            lines = [l.strip() for l in text.split("\n") if l.strip()]

            title = lines[0] if lines else "N/A"

            # SKU
            sku = "N/A"
            for line in lines:
                m = re.match(r"SKU[:\s]*([A-Za-z0-9\-_\/]+)", line, re.IGNORECASE)
                if m:
                    sku = m.group(1).strip()
                    break

            # Skip footer links
            if sku == "N/A" and not url:
                continue

            # Price and SRP
            price = "N/A"
            srp   = "N/A"
            for line in lines:
                if "€" not in line:
                    continue
                m = re.search(r"€\s?[\d.,]+", line)
                if not m:
                    continue
                amt = m.group(0).replace(" ", "")
                if re.search(r"suggested retail", line, re.IGNORECASE):
                    if srp == "N/A":
                        srp = amt
                else:
                    if price == "N/A":
                        price = amt

            # Stock status — no qty (not shown on listing pages)
            stock = "N/A"
            for line in lines:
                m = re.match(r"In stock in week\s*\d+", line, re.IGNORECASE)
                if m:
                    stock = m.group(0).strip()
                    break
                if re.search(r"\bin stock\b", line, re.IGNORECASE):
                    stock = "In stock"
                    break
                if re.search(r"out of stock|sold out|niet op voorraad", line, re.IGNORECASE):
                    stock = "Out of stock"
                    break

            products.append({
                "category":               category_name,
                "title":                  title,
                "sku":                    sku,
                "stock_status":           stock,
                "qty":                    "N/A",
                "price":                  price,
                "suggested_retail_price": srp,
                "url":                    url,
            })

        except Exception:
            continue

    return products


# --------------------------------------------------------------------------- #
# CATEGORY SCRAPER — paginate through all pages
# --------------------------------------------------------------------------- #

def product_key(p):
    sku = p.get("sku")
    if sku and sku != "N/A":
        return f"sku:{sku}"
    return f"url:{p.get('url')}"


def scrape_category(driver, category_name, category_url, state):
    log_section(f"CATEGORY: {category_name}")
    ensure_logged_in(driver)

    all_new = []
    page    = 1

    while True:
        url = build_page_url(category_url, page)
        log_info(f"Loading page {page}: {url}")

        if not safe_get(driver, url, what=f"'{category_name}' p{page}"):
            log_error(f"Could not load page {page} of '{category_name}'.")
            break

        products = scrape_tiles(driver, category_name)

        if not products:
            # No tiles found — end of pagination
            if page == 1:
                log_warning(f"No products found on page 1 of '{category_name}'.")
            else:
                log_info(f"No more products after page {page - 1}.")
            break

        new_on_page = [p for p in products if product_key(p) not in state["products"]]

        if not new_on_page:
            log_info(f"Page {page}: all products already seen — pagination complete.")
            break

        for p in new_on_page:
            state["products"][product_key(p)] = p
            log_success(
                f"  {p['title']} | SKU: {p['sku']} | {p['stock_status']}"
                + f" | {p['price']}"
                + (f" | SRP: {p['suggested_retail_price']}"
                   if p["suggested_retail_price"] != "N/A" else "")
            )

            if SAMPLE_LIMIT > 0 and len(state["products"]) >= SAMPLE_LIMIT:
                log_info(f"Sample limit of {SAMPLE_LIMIT} reached.")
                save_checkpoint(state)
                export_products(state)
                return "sample_done"

        all_new.extend(new_on_page)
        log_info(f"Page {page}: {len(new_on_page)} new products (total so far: {len(all_new)}).")
        page += 1

    log_info(f"Category '{category_name}' complete: {len(all_new)} new products.")
    save_checkpoint(state)
    export_products(state)
    return True


# --------------------------------------------------------------------------- #
# MAIN
# --------------------------------------------------------------------------- #

def run_scraper():
    state  = load_checkpoint()
    driver = None
    try:
        log_info("Starting Chrome...")
        driver = create_driver()
        wait_for_login(driver)

        for cat_name, cat_url in CATEGORIES.items():
            if cat_name in state["completed_categories"]:
                log_info(f"Skipping completed category: {cat_name}")
                continue

            result = scrape_category(driver, cat_name, cat_url, state)

            if result == "sample_done":
                log_section("SAMPLE DONE")
                log_success(f"{len(state['products'])} products saved.")
                break
            elif result:
                state["completed_categories"].append(cat_name)
                state["current_category"] = None
                save_checkpoint(state)
                export_products(state)
                log_success(f"Category '{cat_name}' complete.")
            else:
                save_checkpoint(state)
                log_warning(f"Category '{cat_name}' failed — will retry next run.")

        log_section("DONE")
        log_success(
            f"Scraping finished. {len(state['products'])} unique products "
            f"saved to {XLSX_FILE} / {JSON_FILE}."
        )

    except KeyboardInterrupt:
        log_warning("Ctrl+C — saving progress...")
        save_checkpoint(state)
        export_products(state)
        log_checkpoint("Progress saved. Re-run to resume.")

    except WebDriverException as e:
        log_error(f"Browser error: {e}")
        save_checkpoint(state)
        export_products(state)
        log_checkpoint("Progress saved. Re-run to resume (log in again).")

    finally:
        if driver:
            try:
                driver.quit()
            except WebDriverException:
                pass


if __name__ == "__main__":
    signal.signal(signal.SIGINT, signal.default_int_handler)
    if "--sample" in sys.argv:
        idx = sys.argv.index("--sample")
        try:
            SAMPLE_LIMIT = int(sys.argv[idx + 1])
        except (IndexError, ValueError):
            SAMPLE_LIMIT = 10
        log_info(f"Sample mode: stopping after {SAMPLE_LIMIT} products.")
    run_scraper()
