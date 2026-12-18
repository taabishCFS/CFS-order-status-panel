# What is left: read from every file in docs/ (18 December 2026)

Sources: `pending-items.md` (4 Dec), `todo.md` (8 Dec), `order-list-and-detail-remaining.md` (23 Nov), `cron-audit.md`, `auto-allocation.md`, `cfs-hub-plan.md`, `support-tickets-design.md`, `production-config.md`, `ud-launch-checklist.md` (18 Dec). Those older files are partly out of date: since they were written the app got Revolut Orders, Service Issue By Vendor, automatic allocation, the container alert, balance reminders, Trustpilot invitations, the Scotland rule, supplier discount steps, multi-store (guide v180 to v194) and more. Only what is still open is listed here.

Legend: **Me** = I can build it. **You** = a check, a decision or data from you. **Staff** = needs an answer from the admin head.

## A. Worth doing during the Urban Deco trial

| # | Item | Who | Notes |
|---|---|---|---|
| A1 | Scenario scorecard, 20 rows | You, then me for failures | `docs/scenario-scorecard.md` |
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
| B1 | Strikethrough for cancelled container allocations in the Assigned By box | The app removes them now; the old page struck them through |
| B2 | Admin Login Activity page | Not built. The app has the Activity log, not a login history |
| B3 | Emails list shows raw template keys | Show the template names instead |
| B4 | Order page left column has empty space | Layout only |
| B5 | Auto-allocation: check the clearance brand name and lines with no status | Needs real data to confirm |
| B6 | Import SO & Expected Dates (bulk) | Parked by choice. Build only if staff still need it |
| B7 | Refund Transactions, Supplier Outstanding Summary, Container Stock reports | The three most useful of the website reports that are not built |
| B8 | Prisma 7 upgrade, then vitest 5 | After the trial. Plan in `docs/audit-2026-12-17.md` |

## C. Blocked on a staff answer or sample (from `questions-for-admin-head`)

| # | Item | Blocked on |
|---|---|---|
| C1 | Weight, volume and boxes per order line; 20Kg TNT orders; empty FurDeco columns | Questions 2 to 4 |
| C2 | Xero codes | Question 1 |
| C3 | FurDeco auto-mark, sample blinds follow-up, which cron jobs still run | Questions 43 to 47 and `cron-audit.md` |
| C4 | Add To Accounts, Add To De-allocate list | What they record and who reads them (A3, A4 in `order-list-and-detail-remaining.md`) |
| C5 | Refund list: Collection button, who may mark refunded, the Refund Initiated email wording | Q25, Q27, Q28 |
| C6 | Export 1 (needs production cost) and Export 2/3 accuracy | Q19, Q21 |
| C7 | Store Orders filter, Site/By/Source mapping | Q22, Q24 |
| C8 | Which statuses send an email automatically, and who may send bulk email | Q18, Q23 |
| C9 | Revolut: whether still used; Online Order / Store Order list: what it is for | Staff |
| C10 | Real VAT rule on configuration price-difference lines | Accounts team |

## D. Bigger projects, not started

| # | Project | State |
|---|---|---|
| D1 | **Support tickets panel** (Gmail threads as tickets) | Designed (`support-tickets-design.md`), all questions answered 8 Dec, ready to build when asked |
| D2 | **Shop, POS and Store orders** (Shop Orders, Pay by Card, Pay by Cash, Shop Delivery Booked, Store Price Update) | Needs the POS answers (questions 6 to 10). The Store Price Update report has nothing to read until the POS exists |
| D3 | **Move CFS's order history from the old PHP app** | Not planned yet. Needed before CFS becomes the hub and the old app is switched off |
| D4 | **Productising** as an order system for other businesses | Idea only. The new-store runbook is the first step |

## E. Decided no, or scope not needed

V12 Approval Status, De-Allocated Stock List, Panther / Prebook / Kinetic orders, Gallery pages, Gallery stock import, Supplier Purchase Orders Report, Updated Invoices Report. The website admin pages (Catalogs, Admin analytics and SEO, Settings blog / banners / static pages) are left to Shopify, Klaviyo and Google unless the admin head names one staff cannot do without.

## F. Before the real go-live

1. Render plan that does not sleep, and the configurator on a paid instance (stops "Configuration is unavailable right now (timeout)").
2. Supabase backups.
3. Email out of test mode (needs the review link, sender and BCC answers).
4. Trustpilot address for each site.
5. `read_users` for verified staff names (Shopify Plus or Advanced).
6. Take the live store off `READ_ONLY_SHOPS` only after the scorecard passes. Keep the rollback.
7. Run every pending migration on the live database.
8. Final security pass and `npm audit` again.

## G. Suggested order

1. You: deploy is live, so run A1 to A3 first. They show what to fix.
2. You: A4 to A6 while the scorecard runs.
3. Me: fix every scorecard failure, then B1 to B3 (small, no blockers).
4. You: put the staff questions in section C to the admin head. Each answer unlocks a build.
5. Me: D1 (support tickets) once the trial is stable, then D3 (CFS history) when CFS's Shopify store is near.
