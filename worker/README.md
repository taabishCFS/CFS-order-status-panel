# Stock fetch worker

Collects supplier stock files that cannot arrive by email and turns hard-to-read files into the standard layout. It runs outside Render (GitHub Actions, `.github/workflows/stock-worker.yml`, hourly) because it needs a real browser for some suppliers.

- `run.py fetch`: asks the app which suppliers are due (Supplier master: stock source **online**, frequency; the **Fetch at next run** button on Stock mail) and runs the old stock tool's connector for each. The supplier's website login is handed over by the app for that call only and written to a temporary folder that is deleted afterwards.
- `run.py convert`: takes files the app could not read by column mapping (PDF, old `.xls`, suppliers marked *Needs its own converter*), converts them with the old tool's processors (`stock_tool/processors`: Time Living 304, Country Living 130, Homebrands 219, Beehive 315) or a generic table reader, and sends the standard CSV back. Also Alexander Rose 264 (PDF), Homebrands 219 (every PDF of one mail merged into one list) and Exclusive Sofas 307 (no product codes: rows are written as `name:<name>` and the app matches them to the brand's products by the words in the title, `app/stock/stock-name-match.js`).
- The app applies what the worker sends like mail that just arrived (with **Apply stock lists automatically** on, without anyone).

## Setup
1. On Render add `WORKER_SECRET` (a long random string). In GitHub: secret `WORKER_SECRET` (same value) and variable `APP_URL`.
2. Stock mail page: tick **Fetch stock files from supplier websites**.
3. Supplier master: stock source **online**, a frequency, and the website login (saved encrypted).

`scraperx/` is CFS ScraperX's fast scrapers (Dutch Imports, House Nordic, J-Line by Jolipa, Livingfurn, Garden Trading, Libra Interiors; Richmond Interiors uses the old connector). `scrape.py` runs one in a temporary folder with the login the app hands over, then turns its workbook into the standard CSV (status words like `In stock in week 8`, `+100` quantities and `8. Jan 2027` dates are normalised; see `tests/test_scrape.py`). Its Windows-only secure storage is replaced by plain files in that temporary folder.

`stock_tool/` is the old desktop tool's connectors and processors, copied unchanged (no secrets in it). Connector logins are read from `STOCK_DATA_DIR/secrets.json`, which `fetch.py` writes to a temporary folder for the one supplier being fetched.

The repository is **public**, so it must hold no business data or logins: the Beehive SKU crosswalk (`Beehive_SKU_Map.xlsx`) is git-ignored and written from the GitHub secret `BEEHIVE_SKU_MAP_B64` (the file, base64 encoded) before each run; without it Beehive files report a clear error. Supplier logins are never in the repo (the app hands them over per call).

Tests: `python -m unittest discover -s worker/tests`.
