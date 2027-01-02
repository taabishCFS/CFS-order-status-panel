# What is left: read from every file in docs/ (updated 26 December 2026)

Sources: `pending-items.md` (4 Dec), `todo.md` (8 Dec), `order-list-and-detail-remaining.md` (23 Nov), `cron-audit.md`, `auto-allocation.md`, `cfs-hub-plan.md`, `support-tickets-design.md`, `production-config.md`, `ud-launch-checklist.md` (18 Dec). Those older files are partly out of date: since they were written the app got Revolut Orders, Service Issue By Vendor, automatic allocation, the container alert, balance reminders, Trustpilot invitations, the Scotland rule, supplier discount steps, multi-store (guide v180 to v194) and more. Only what is still open is listed here.

Legend: **DONE** = finished (with the guide version); **OPEN** = still to do. Mark every item here as it is finished. **Me** = I can build it. **You** = a check, a decision or data from you. **Staff** = needs an answer from the admin head.

## A. Worth doing during the Urban Deco trial

| # | Item | Who | Notes |
|---|---|---|---|
| A1 | **DONE** Scenario scorecard, 19 of 20 pass, row 20 skipped | You, then me for failures | `docs/scenario-scorecard.md` |
| A2 | Site details: Urban Deco logo upload, phone check, test email of each type | You | D2, D3 on the launch checklist |
| A3 | Setup data on the hub: supplier emails, brand terms, permissions, dollar rate, free stock, containers | You | E2 to E5. Suppliers can be imported from CSV (the 72-supplier file in Downloads) |
| A4 | Real-data checks: bulk proforma with a real file, Instock CSV and FurDeco file downloads in a browser, printing several delivery notes, the ✖ remove and a real assign in the Assigned By box | You | Listed in `todo.md` C |
| A5 | Live checks of older features: Revolut Orders, Service Issue By Vendor, Process Order email to the supplier test address, containers due-soon list and alert email, balance reminder on a test order | You | `todo.md` C |
| A6 | Non-admin staff check | You | G4 |
| A7 | Uptime monitor, Render alerts, daily task list, problem channel | You | C5, H1, H3 |
| A8 | Dev store clean-up: capture method back to "Automatically at checkout", cancel order #1045 | You | `todo.md` B |
| A9 | Add the new store to `AUTO_ALLOCATE_SHOPS` on Render so the background jobs run for it | You | Automatic allocation, container alert, balance reminder run only for listed stores |
| A10 | Set `TRUSTPILOT_INVITE_EMAIL` fallback and `SCOPES` (with `read_all_orders`) on Render | You | `todo.md` G |

## B. Small builds I can do when you want them

| # | Item | Notes |
|---|---|---|
| B1 | **DONE (v195)** Strikethrough for cancelled container allocations in the Assigned By box | Cancelled ones now show struck through |
| B2 | **DONE (v195)** Admin Login Activity page | Settings, managers only, with CSV |
| B3 | **DONE (v195)** Emails list shows template names | Readable names instead of raw keys |
| B4 | DROPPED (21 Dec) Order page left column has empty space | The order page layout stays exactly like the old page; do not change it unless the user asks |
| B5 | OPEN Auto-allocation: check the clearance brand name and lines with no status | Needs real data to confirm |
| B6 | PARKED Import SO & Expected Dates (bulk) | Parked by choice. Build only if staff still need it |
| B7 | **DONE (v196)** Refund Transactions, Supplier Outstanding Summary, Container Stock reports | In Downloads |
| B8 | OPEN **Upgrades before go-live** (decided 28 Dec: upgrade in dev, not after launch): Prisma 6.19 to 8 (skips 7: driver adapter and config file change), then React Router v8 (turn on the 5 future flags: middleware, route module splitting, Vite Environment API, request handling, data request URLs), then vitest 5. Do after B30 is finished | Order: user commits first; one upgrade at a time; run `npx vitest run` and `npm run build` after each; take a Supabase copy first (free plan has no backups); try locally, then Render for a day. Also set `PRISMA_HIDE_UPDATE_MESSAGE=1` in Render's Environment tab to hide the update box. Plan in `docs/audit-2026-12-17.md` |
| B9 | **DONE (v207)** Order Reports CSV shows `CFS1052` for dev-store orders | Same as the lists; live orders already read `UD3304` |
| B10 | **DONE (v203-v206)** Support tickets panel: list, ticket page, auto-assign to fewest tickets, manual assign, sender rules, website form entry, reports | Needs migrations 20261240090000 and 20261241090000 and `SUPPORT_INTAKE_TOKEN` on Render |
| B11 | **DONE (v208)** Support extras: add mailboxes and departments, rename a department, merge tickets, ticket changes in the order's Activity log | Needs migration 20261242090000 |
| B13 | **DONE (v209)** Support: query types, review tab, supplier mail skipped, postcode narrowing, brand filter, tick and assign, Flagged tab, daily overdue email, new ticket page, tickets at the end of the order page | Needs migration 20261243090000 and a timer on `/api/cron/support-overdue` |
| B14 | **DONE (v213)** Support: Create supplier ticket (form with template and the brand's supplier address; linked ticket; own tab; email queued) | The supplier's reply joins the ticket only once the mailbox is connected (B12). Form opens inline, not as a pop-up |
| B15 | **DONE (v214), to try on a real order** Support: Create replacement order (RCFS) from a ticket and the order page; no-charge order, R-name, statuses, Service Issue rows, ticket trail | Decided 22 Dec: real Shopify order with the next Shopify number, shown as R + original; customer owes nothing |
| B17 | **DONE (v221)** Replacement order emails the supplier the order form (tick box on the form, on by default) | Photo links are not in that template: they go in supplier tickets |
| B18 | **DONE (v221)** Replacement order for orders of the other linked stores: made in the hub, original items Completed in our own records | Not tried live. If the original's history is over 20 entries, the archive write is blocked on a read-only store and shows as a warning |
| B19 | **DONE (v221)** Photos required on replacement orders, supplier tickets and tickets about damage, a fault or a missing or wrong item | Migration 20261246090000. Photos are Shopify Files in the main store |
| B16 | **PART DONE (v234)** Reply from the ticket and from the order page, with the team signature, and a ready-made replies list under Support settings. Still to do: the actual reply wording (you will send it, or managers can type it in Support settings) and the signature icons and badges (now typed on Support settings > Reply signature as https links; section F item 9) | Needs the replies and the signature pictures from the admin head |
| B12 | **DONE (v215), import of old mail DROPPED (28 Dec, by choice)** Support mailbox connection by Gmail (read new mail, staff replies sent from Gmail read back). Old unresolved mail is not imported: only new mail becomes tickets | Replying from the app is B16 |
| B20 | **DONE (v226-v227)** Service Issue pages in the old CFS look: Service Issue (Sameer), Service Issues, By Vendor, and the new Service Issue Report Images page | Tick boxes feed the CSV |
| B21 | **DONE (v228-v232)** Top menu bar with drop-downs on every staff page; 85 duplicate navigation buttons removed | Menu classes renamed after a clash on the order page |
| B22 | **DONE (v230)** Support: "Opened" history line (who opened a ticket, once a day each) | Gmail cannot say who read mail outside the app |
| B23 | **DONE (v233)** Support search looks through every ticket, any tab and kind | SUPPLIER tag in the list |
| B24 | **DONE (v224-v225)** Order page Save ticket button: validates on click, red message naming what is missing | Root cause of the greyed-out look never found |
| B25 | **DONE (v231, v235)** LINK button and the new-tab arrow stay on one line | |
| B26 | **DONE (v236-v237)** Orders list (By Order) uses the Orders by Brand table; Lines works for another store's orders | Not yet seen in a browser |
| B27 | **DONE (already built, checked 28 Dec)** Export 1 is the Export button on Orders by Brand; its columns, cost (Shopify Cost per item) and totals match your order_export.csv sample | Check Cost per item is filled on the live products |
| B28 | **DONE (v240)** Store orders only filter on the Orders list; Source column from Shopify's channel (Shop, Website, Phone/Admin) when there is no source tag | By still needs the taken-by tag or `read_users` (go-live item 5) |
| B29 | **DONE (v241)** Add / remove sites and choose the default site on Settings > Site details (nothing about CFS is fixed in the code any more, except the starting seed for an empty shop) | Migration 20261248090000 |
| B30 | OPEN **Hardcoding audit** (rule from 28 Dec: nothing the team may change is hardcoded). **DONE:** the reply signature and team name per mailbox (v242); the company details on documents (v243); the shop payment names (v244); the text marks in the order lists (v245); the site spellings, matched to the Settings sites when an order is saved (v246). **Still found:** the delivery-note and return status lists in `app/orders/documents.js`; the Support departments' and mailboxes' starting values; the company address and map link inside the email layout seed (editable as email templates) | Needs a pass file by file: each becomes data with a Settings editor |
| B31 | **DONE (v247)** Send the app's emails through the connected mailboxes (Gmail API) instead of Resend: `app/email/gmail-send.server.js`, `MAIL_PROVIDER=gmail`; mailbox chosen by the email's reply-to address | Needs on Render: `MAIL_PROVIDER=gmail`; then try in log, test, live. Not yet tried against real Gmail. See `docs/mailbox-sending.md` |
| B32 | **DONE (v248)** Wake the configurator in the background when the order list or an order page opens (`CONFIGURATOR_WARMUP=1`, dev only; not needed on a plan that does not sleep) and wait up to 45 s for the first configuration answer; the configuration price-difference line shows a dash, not "Unavailable", as its SKU | Set `CONFIGURATOR_WARMUP=1` on Render for dev. Not yet tried against the real configurator (it pings the configurator's home page `/`; the configurator has no `/healthz` route, which logged a 404 error when that was tried) |
| B33 | OPEN **SKU for the configuration line.** The `[cfg:…]` price-difference line is a custom Shopify line, so it has no SKU or variant. It is one of the CFS products/variants, so work out how to give it that product's SKU/code (for example copy it from the configured line it belongs to, or add a variant) | Needs a decision on where the SKU comes from; check how the legacy app printed it on invoices and supplier forms |
| B34 | OPEN **Stock automation** (design agreed 1 Jan 2027, `docs/stock-automation.md`): B34a **DONE (v249)** supplier master page with price and data last-updated dates and reports (`/supplier-master`; import `CFS2030/StockAutomation/supplier-master-import.csv`); B34b **DONE (v250, manual CSV upload)** stock list matching and update of Shopify stock (inventory, inOutStock, DueDate, vNotificationTitle) with an on/off switch and a target-store setting (`/stock-update`; needs the new stock permissions: set Render `SCOPES` to `read_orders,read_all_orders,write_orders,write_order_edits,read_products,write_products,read_inventory,write_inventory,write_app_proxy,read_files,write_files`, redeploy, then `shopify app deploy` and approve on each store; the automatic runs come with B34c and B34d);  B34c **DONE (v252, first version)** stock emails kept from the support mailboxes and from IMAP stock mailboxes (ffosdata by app password): sender matching, per-supplier column mapping (old tool's mappings loadable), Preview/Apply through Stock update, not-recognised list, own on/off switch (`/stock-mail`; migration 20261255090000; add the ffosdata mailbox on the page; it needs MAIL_TOKEN_KEY); "Fetch earlier stock mail" button reads the connected mailboxes back up to 90 days, by supplier sender and by stock words + supplier name (migration 20261256090000 adds the editable words); B34c3 DONE (guide v252): columns detected from the values, file name starts (migration 20261257090000), automatic apply for confirmed suppliers with a limit (migration 20261258090000); still OPEN **B34c2** per-brand converters for the special brands (Exclusive Sofas 307, Country Living 130, Time Living 304, Beehive 315, Homebrands 219, Alexander Rose 264) and PDF/.xls files, and automatic Apply (today a person checks each file); B34d fetch worker for the 20 online and 6 scraped brands; B34e supplier emails (reminders 3 times a year, unanswered-reminder flag and admin email, missing/extra products; **its own on/off switch in Settings covering the reminder emails, the unanswered-reminder flag and the admin email, off until the team switches it on**) | Needs: the email wordings (fetch worker starts as a Render service); ffosdata app password entered by the user on Render or the settings page, never in chat |

## C. Blocked on a staff answer or sample (from `questions-for-admin-head`)

| # | Item | Blocked on |
|---|---|---|
| C1 | Weight, volume and boxes per order line; 20Kg TNT orders; empty FurDeco columns | Questions 2 to 4 |
| C2 | Xero codes | Question 1 |
| C3 | FurDeco auto-mark, sample blinds follow-up, which cron jobs still run | Questions 43 to 47 and `cron-audit.md` |
| C4 | Add To Accounts, Add To De-allocate list | What they record and who reads them (A3, A4 in `order-list-and-detail-remaining.md`) |
| C5 | Refund list: Collection button, who may mark refunded, the Refund Initiated email wording | Q25, Q27, Q28 |
| C6 | Export 2/3 accuracy (samples already shared) | Nothing new: check with real files. Export 1 moved to B27 |
| C7 | **DONE (28 Dec, answered)** Store Orders filter, Site/By/Source mapping | See B28 |
| C8 | Which statuses send an email automatically, and who may send bulk email | Q18, Q23 |
| C9 | Revolut: whether still used (question 22). Online Order = sister stores' orders, Store Order = shop sales (answered 28 Dec) | Staff |
| C10 | **DONE (28 Dec, answered)** VAT on configuration price-difference lines: prices include VAT, the configured item's price is its selling price | Nothing to build |
| C11 | **OPEN, parked 24 Dec** Furdeco and FedEx tracking: a Furdeco delivery tracking page (consignment, stage, route and drop, ETA, hourly updates, Cancel booking), a FedEx tracking page, and a tracking panel on the order page (Tracking No., Furdeco stages, Track / Refresh, Weight & Details, Book with Furdeco, Cancel Furdeco booking, depot email, activity log). Our Tracking section only saves a courier number and emails it; the old code we hold has only the manual TNT number | The new PHP code for these pages and the Furdeco API details (docs, keys go only in Render's Environment tab); a FedEx tracking screenshot and FedEx API keys; where consignment numbers come from |

## D. Bigger projects, not started

| # | Project | State |
|---|---|---|
| D1 | **DONE** Support tickets panel | Built (B10 to B16, B22 to B24). Open parts: B12 import of old mail, B16 reply wording and signature pictures |
| D1b | OPEN (on the go-live list, section F item 10) Customer returns and refunds page on the live CFS store | Feasible: `docs/customer-returns-feasibility.md` |
| D2 | **Shop, POS and Store orders** (Shop Orders, Pay by Card, Pay by Cash, Shop Delivery Booked, Store Price Update) | Needs the POS answers (questions 6 to 10). The Store Price Update report has nothing to read until the POS exists |
| D3 | **Move CFS's order history from the old PHP app** | Not planned yet. Needed before CFS becomes the hub and the old app is switched off |
| D4 | **Productising** as an order system for other businesses | Idea only. The new-store runbook is the first step |

## E. Decided no, or scope not needed

V12 Approval Status, De-Allocated Stock List, Panther / Prebook / Kinetic orders, Gallery pages, Gallery stock import, Supplier Purchase Orders Report, Updated Invoices Report. The website admin pages (Catalogs, Admin analytics and SEO, Settings blog / banners / static pages) are left to Shopify, Klaviyo and Google unless the admin head names one staff cannot do without.

## F. Before the real go-live

1. Render plan that does not sleep, and the configurator on a paid instance (stops "Configuration is unavailable right now (timeout)").
2. Supabase backups.
3. Email out of test mode (needs the review link, sender and BCC answers). Sending is through the connected mailboxes (`MAIL_PROVIDER=gmail`, B31): connect every address the sites use, and check each mailbox's daily limit.
4. Trustpilot address for each site.
5. `read_users` for verified staff names (Shopify Plus or Advanced).
6. Take the live store off `READ_ONLY_SHOPS` only after the scorecard passes. Keep the rollback.
7. Run every pending migration on the live database.
8. Final security pass and `npm audit` again.
9. Reply signature pictures: the social media icons and award badges as public links (upload to Shopify Files, copy the links), then fill `SIGNATURE_IMAGES` in `app/support/reply.server.js`. The CFS logo is set on Settings > Site details > CFS.
10. Customer returns and refunds page on the live CFS store (D1b): customers sign in, see their orders and ask for a return or refund. Build it once the live CFS Shopify store exists; it needs the return rules (question 14). See `docs/customer-returns-feasibility.md`.

## G. Suggested order

1. You: deploy is live, so run A1 to A3 first. They show what to fix.
2. You: A4 to A6 while the scorecard runs.
3. Me: fix every scorecard failure, then B1 to B3 (small, no blockers).
4. You: put the staff questions in section C to the admin head. Each answer unlocks a build.
5. Me: D1 (support tickets) once the trial is stable, then D3 (CFS history) when CFS's Shopify store is near.
- **New tables (standing rule):** every new list uses `app/ui/TidyTable.jsx` (tidy box, scroll bar above and below).

- **OPEN (last, by agreement 2027-01-02): shared sign-in helper for the API routes.** About 40 `app/routes/api.*.jsx` files repeat the same start (authenticate, staff check, permission refusal, JSON body). Make one helper and move the routes over in small batches, running the tests after each batch. About 600 lines fewer. Also open from the audit: turn the error body in `_staff.jsx` into plain text instead of HTML; dependency advisories go with the B8 upgrades.

- **B34d DONE (guide v253, migration 20261259090000):** supplier website fetch worker (`worker/`, `.github/workflows/stock-worker.yml`, `/api/worker`, Stock mail > Supplier websites) and the converters for PDF / .xls / own layouts (B34c2, partly). **Still OPEN:** converters for Exclusive Sofas 307 and Alexander Rose 264; Homebrands 219 several PDFs merged into one list; connectors needing FTP/account fields; trying the worker against the real supplier sites; B34e supplier emails.

- **B34e DONE (guide v254, migration 20261260090000):** supplier emails (Supplier master > Supplier emails): reminders, unanswered flag + admin email, missing/extra products email after an automatic update; one switch, off by default; wording is a draft to edit. **Still OPEN:** the team's own wording; trying it with a real supplier address (MAIL_MODE test first); the missing/extra email is sent only after an automatic update (not a manual apply).
- **B34f DONE (guide v255, no migration):** CFS ScraperX scrapers (Dutch Imports, House Nordic, Jolipa, Livingfurn, Garden Trading, Libra) in the worker (`worker/scraperx`, `worker/scrape.py`); converters for Alexander Rose 264, Homebrands 219 (merged PDFs) and Exclusive Sofas 307 (name matching in `app/stock/stock-name-match.js`). **Still OPEN:** none of it has run against the real sites or PDFs (no samples of the 264/307/219 PDFs were available to test on, only the old tool's logic ported); the Jolipa scraper lists Summer/Winter 2026 catalogue sections (its own code) and must be updated for new seasons; the 6-week in-stock rule for 307 is a constant in `worker/exclusive_sofas.py` (not a setting); Garden Trading and Libra have no Brand ID in the supplier master sheet, so they are found by name.
- **B34g DONE (guide v256, migration 20261261090000):** connector extras (FTP Host column for Indian Hub, Account column used as Core Products' account code; Beehive's key goes in Password), Exclusive Sofas in-stock weeks is a Supplier master setting (was 6 in code), and the missing/extra products email can be sent after a manual apply (tick box on Stock mail). Still OPEN from B34f: Jolipa seasons, Garden Trading/Libra Brand IDs, the real-site tests.
