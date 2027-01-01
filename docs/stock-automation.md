# Stock automation (design, agreed 1 Jan 2027)

Replace the desktop stock tool (`CFS2030/StockAutomation/stock_tool`) and the manual upload to the old app. Source material: the supplier master sheet (`Master File - Supplier Details - 23-12-2026 1.xlsx`: 77 brands on the "CFS Online" tab, the rest of its 272 rows are empty, plus 17 on "New Brands"), the stock tool, and CFS_ScraperX.

## The brands
- 47 of the 77 brands have an automatic stock source: 21 by email (stock list attached), 20 online (log in to the supplier site and download), 6 scraped from the website.
- Frequency per brand: Daily (17), 3 Times a Week (18), Weekly (12).
- Special flows in the old tool: Exclusive Sofas (307, PDF lead times), Country Living (130, multi-sheet), Homebrands (219, several PDFs), Beehive (315, SKU crosswalk), Time Living (304, wide layout), Alexander Rose (264, PDF).
- The sheet holds supplier website logins in plain text. They must be stored encrypted in the app (like the mailbox tokens), never in the repo, chat or docs.

## What the old tool produced (and what the app now writes to Shopify)
- Products import: `vSKU, Item Num, Next Available, inOutStock, OnHand, Delivery Time`. Variants import: `iProAttrId, iProductId, vOnHand, vOnWater, vDueDate, vinOutStock, Delivery Time`.
- In Shopify: inventory quantity, `custom.inoutstock`, `custom.duedate` (product and variant), and **`custom.vnotificationtitle` = delivery time / lead time** (decided 1 Jan). Variants also have `stock_status_override` and `override_cutoff`.
- Match key: the supplier's product code against the product code / SKU (the old tool's `detect_match_column` and set/bundle "code break" rules are ported).

## Decisions (1 Jan 2027)
1. **Fully automatic build, with an on/off switch** for the automation. For the trial, test with the brands and stock that are on Urban Deco.
2. **Target store is a setting.** Default: the hub dev store only. A setting chooses which stores are updated (so Urban Deco, or other stores, can be switched on for the trial). Live stores stay read-only until cutover (`READ_ONLY_SHOPS`).
3. **Delivery time = `vNotificationTitle`** (the lead time from the brand sheet).
4. **Reminder not answered:** flag the brand in the system and email the admin.
5. **ffosdata@gmail.com:** read with a Google app password (IMAP), stored encrypted. Needs 2-step verification on that account. The Google sign-in used for the other mailboxes is "Internal" (cfsonline.co.uk only), so it cannot be used for this account.

## Pieces, in build order
1. **DONE (guide v249)** Supplier master page (Settings > Supplier master): import the sheet; stock source, frequency, price and data last-updated dates (editable, with who/when); price and data reports with filters and CSV export.
2. **DONE (guide v250)** Stock list to Shopify (Stock update page): CSV upload in the old tool's standard layout, preview, apply to the chosen stores, run log, on/off switch, target stores (read-only stores refuse writes). Matching, status, date, set-code, set-size and multiples rules are ported from the old tool (`app/stock/stock-rules.js`). Product-level status is set from the variants only when every variant of the product is in the list. Order-ahead (`stock_status_override` + `override_cutoff`, set by the variant-sync-tool's order-ahead step; rule copied from that tool): an out-of-stock variant due today or later and before its cut-off is kept at quantity 5 while the real status, date and delivery time are written as usual; once it no longer qualifies (back in stock, no date, date passed, due after the cut-off) the variant's override and cut-off are cleared and the quantity goes back to normal; the product's override is cleared when no variant keeps one. Setting a new order-ahead is not part of this page. Delivery time is written only for in-stock variants; a restock date is written as YYYY-MM-DD (or NA), as the stores already hold it.
3. **DONE (guide v252, first version)** Mailbox reading (Stock mail page): a mail from a supplier (sender from the Supplier master, or senders typed per supplier, with optional subject words) with a CSV/XLSX attachment is kept instead of becoming a ticket; read from the connected Gmail support mailboxes and from IMAP stock mailboxes (app password, stored encrypted). Unknown senders in a stock mailbox go to a "Not recognised" list to assign. Per supplier column mapping (the old tool's `mappings/*.json` loaded from `app/stock/old-tool-mappings.json`, and its auto-detect hints), then Preview/Apply through Stock update. Own on/off switch, off by default; only mail after switch-on is read; files kept 90 days. **Still to do (B34c2):** the per-brand converters (307, 130, 304, 315, 219, 264), PDF and old .xls files, and applying a list automatically (today a person checks each file).
4. Fetch worker for the 20 online and 6 scraped brands: a separate small Python program that reuses the existing connectors and sends files to the app over a signed call. Runs outside Render (see below).
5. Supplier emails (**one on/off switch in Settings for the reminder emails, the unanswered-reminder flag and the admin email; off by default; decided 1 Jan 2027**): price and data reminders three times a year (due 4 months after the last-updated date; editing the date moves the next send; every send recorded), a flag plus admin email when a reminder is not followed by a new date, and the missing/extra products email (wording to come). Test mode and approval first.

## Open
- Several Shopify brand names for one supplier (for example Actona and Actona Company): type them on the Supplier master page separated by a semicolon.
- The stock update needs the new app permissions (read_inventory, write_inventory, write_products): `shopify app deploy`, then approve on each store.
- The fetch worker first runs as a Render service (decided 1 Jan 2027); if Render cannot handle the browser work, move it to a small rented server.
- How long after a reminder before it is flagged and the admin is emailed (proposed 30 days, a setting).
- The missing/extra products email wording (user will send it) and the reminder wording.
