# Pending items: audit against the legacy admin

Audited 4 December 2026. Source of truth for the legacy side: the live menu in `master_adm_book_27/include/header.php` (every menu entry, including Admin, Catalogs, Import, Export Catalog and Settings, which had not been seen before). Source for the app side: the pages in `app/routes`, `progress.md` and the memory notes. Legacy pages were matched by name and purpose, not read line by line, so "Built" means the page exists and was live-tested per `progress.md`.

Legend: **Built** = in the app. **Decided no** = a staff or user decision not to copy it. **Not built** = still to do. **Scope?** = website or marketing admin that an order app may not need; needs a decision.

## 1. Order menu

| Legacy page | Status |
|---|---|
| Orders (ord) | Built (Orders, with the order page) |
| Online Order / Store Order (ord_mark) | **Not built** (mark-and-process list per order type). Check what staff use it for. |
| Shop Orders, Pay by Card, Pay by Cash, Shop Delivery Booked (ord_shop, orderdetail_shop) | **Not built.** Belongs to the POS plan (questions 9-13 on the open list). |
| Balance Pending, Payment History | Built |
| V12 Approval Status | Decided no |
| Instock Balance Due, Instock Date Lapsed | Built |
| Refund Orders List | Built (Refunds) |
| Returned Items | Built |
| Supplier Chaseup | Built |
| Clearance Ordered Items | Built |
| Free Stock, SBTS/Display, Container Items | Built (Stock, SBTS, Containers); imports exist (Import Free Stock, Import Container Stock are on those pages) |
| Credit Note, Damage Item(s) | Built |
| Add Marketplace Orders (addEbay) | Skipped for now (1,031-line manual order form). Revisit if staff still key eBay/marketplace orders by hand. |
| De-Allocated Stock List | Decided no |
| Feedback Calling | Built |
| Service Issue Report, Service Issue Orders | Built (Service Issues, Service Issue Orders) |
| Service Issue Report Images / By Vendor / (Sameer) | **Not built as separate pages** (photos open from the Service Issues list). Confirm whether staff need the vendor view. |
| Store Price Update (payment_amount_updates_report) | **Not built, and not buildable yet (checked 8 Dec).** It reports only store orders paid by cash or card in the shop (PayByCashStore / PayByCardStore) and reads the "Price Updated: Net Total, Cash Received, Card Received, Paid, Balance, Refundable" lines the old shop order page wrote. The new app has no store orders and records no such lines, so the report would be empty. Belongs to the POS plan (questions 9-13 on the open list). |
| Revolut Orders (RevolutOrderSummary) | **Not built.** Paypal Orders is built; Revolut has its own reporting page (609 lines). Ask whether Revolut is still used. |
| Paypal Orders | Built |

## 2. Delivery menu

| Legacy page | Status |
|---|---|
| Book Delivery, Delivery Booked, Supplier Collection | Built |
| Completed Delivery, Failed Delivery/Collection, On Hold Delivery | Built |
| Van Management, Area Management | Built (plus Driver Management) |
| Delivery Report CSV (Max), Maxpro CSV upload | Built |
| Instock Delivery Not Booked | Built |
| TNT Orders, Pallet Orders, DHD Orders, FurDeco Orders, White Glove Delivery Orders | Built |
| Allocated From Stock + Delivery Booked | Built |
| Delivery Confirmation (cust_delv_confrm) | Built (customer confirm page, Bulk Reschedule, Not Confirmed email) |
| 20Kg TNT Orders | **Blocked** on weight, volume and box fields (question 5-6) |
| Panther, Prebook, Kinetic Logistics Orders | Decided no |

## 3. Accounts menu

| Legacy page | Status |
|---|---|
| Supplier Payments, Pay To Supplier, Supplier Paid | Built (Pay To Supplier also has Create Payment Batch & Draft Email; supplier discount steps built 5 Dec: percentages per brand on Brand terms) |
| Proforma Payment Report, Credit Payment Report | Built |
| Minerva Supplier Orders | Built, hidden (not in the legacy menu now) |
| Reschedule Delivery Orders | Built |
| Power BI Analytics | Built |
| Brand-wise Order Report, PLA Performance Dashboard, PLA City-wise / Area-wise reports, Payment Verification, Refund Transactions Report, Supplier Outstanding Summary, Sales Summary Report, Container Stock Report | **Not built.** These are links to separate pages on the website (`/PLA/...`, `orderReportByBrand.php`), not part of the admin app. Decide: keep linking to the website, or rebuild the ones staff really use (Refund Transactions, Supplier Outstanding Summary and Container Stock Report look the most useful). |

## 4. Download Order (reports)

| Legacy page | Status |
|---|---|
| Order Reports, Marketing Sales Report, Supplier Sales Summary | Built |
| Xero VAT Invoice Report, Outstanding Payments Summary, Outstanding In-Stock Items, Unpaid Invoices | Built |
| Supplier Purchase Orders Report, Updated Invoices Report | Skipped by the user (27 Nov) |

## 5. Import and Export Catalog menus

| Legacy page | Status |
|---|---|
| Import SO & Expected Dates | **Parked** (bulk upload). |
| Import Gallery Order Stock Data, View Gallery Order Stock | Decided no (Gallery skipped) |
| Bulk Import Products, Update Product Supplier Details, Update Product Stock, Google Merchant Center Feed | **Scope?** Product catalogue work. Products live in Shopify and the configurator, so Shopify's own import and feeds replace these. Confirm. |
| Export, Export by Category, Export by Brand, Export Customer Email IDs, Download Froogle Feed | **Scope?** Same: Shopify exports and Klaviyo cover most of these. Confirm whether staff still use any of them. |

## 6. Catalogs, Admin and Settings menus (website admin)

These manage the website, marketing and analytics rather than orders. Most have a Shopify, Klaviyo or Google equivalent. Recommended: do not rebuild any of them unless the admin head names one staff cannot do without.

- **Catalogs:** Brands, Ranges, Categories, Product, Bulk Edit Products, Product Listings, Pricing Management, FAQs. **Scope?** (Shopify products and collections; Pricing Management may matter, check.)
- **Admin:** Live Dashboard, Visitor Journeys, Purchase Tracking, Visitor Browsing History, Navigation Paths, Customer Dashboard, Customer Insights, Business Insights, Traffic Insights, Sales Analysis, Module Usage, Site Search Terms, Anniversary Reports, Customer Reviews, Website Banners, Private/Unlisted Pages, Sitemap Overview, Google SEO, SEO Metadata, Site Settings, Theme Manager. **Scope?** (analytics, SEO and site tools; not order management.)
- **Admin, people and security:** Administrators, Admin Roles & Permissions (**Built** as the Permissions page, a tick-list per staff member), Admin Login Activity (**Not built**; the app records who did what in each order's history and the Activity log, but has no login history page), Blocked IP Addresses (**Scope?**).
- **Settings:** Coupon Codes (Shopify discounts), Newsletter Subscribers (Klaviyo), UTM Cookies, RC Brand/Range Management, Manage Static Pages, Blog Manager, Infographic Upload, Website Visitor Logs, General Data Reports, Product Sales Analysis, Range-wise Sales Report, Social Media Leads, Overall Sales Reports, Customer Notifications, Google Ads AI / Change Log / Chat. **Scope?**
- **Settings, built:** Email Template Library is Built (Email templates page, with the editor). Dollar rate, brand terms and permissions are Built in the app's own Settings.
- **HELP DESK and AI Support:** **Not built.** Help Desk becomes the Support tickets panel (questions answered 8 Dec, see docs/support-tickets-design.md). AI Support is the website chat assistant; not part of the order app.

## 7. Order page (legacy order detail)

Built: everything on the legacy layout, including Internal Notes with files, email composer, Review Eligible, activity log, Assigned By box, per-item stock buttons and the status history pop-up.

Left over:
1. ~~Automatic stock allocation~~ Built 5 Dec (off until Render settings are added: docs/auto-allocation.md). Still to check: clearance brand name, lines with no status.
2. Strikethrough for cancelled container allocations in the Assigned By box (the app removes them instead).
3. Weight, volume and boxes per order line (question 5).
4. ~~Trustpilot invitation (questions 3, 33)~~ Built 7 Dec: Review Eligible sends the old-style Trustpilot invitation. Each brand has its own address under Settings, Trustpilot invitation addresses (8 Dec); TRUSTPILOT_INVITE_EMAIL on Render is the fallback on Render.
5. ~~Scotland rule on Delivery Booking (question 9)~~ Built 5 Dec (by postcode; needs an area named Scotland). Still: the 12 areas and supplier collection addresses are typed by staff (question 9; 11 is answered).
6. ~~Pay To Supplier discount steps (question 14)~~ Built 5 Dec.
7. Header buttons in Shopify's page header stay Polaris-styled (Shopify controls them). Emails list shows raw template keys. Left column of the order page has empty space.

## 8. Bigger projects (not started)

- Support tickets panel: design written in `docs/support-tickets-design.md`; questions answered 8 Dec; ready to build when asked.
- CFS hub and multi-store (`docs/cfs-hub-plan.md`), including POS and the shop (questions 9-13 on the open list).
- Productising as an order system for other businesses.

## 9. To test with real data

- A real browser download of the ticked Instock CSV and the FurDeco file.
- Printing several delivery notes at once; the red balance on an unpaid Instock order; the skipped-order message.
- The ✖ remove in the Assigned By box and a real assign from the stock pop-up (tried only up to the screen).
- Bulk proforma upload with a real file (file pickers cannot be automated).

## 10. Going live

1. Check the whole app as a non-admin staff member (permissions).
2. Security audit and `npm audit`. **Done 8 Dec (first pass):** non-breaking fixes applied (critical cross-spawn gone) and React Router raised from 7.18.2 to 7.18.7 (fixes the unauthenticated denial-of-service finding); production findings 16 -> 10, none in React Router. **Left:** the Prisma chain (prisma CLI/config, deepmerge-ts, effect: needs Prisma 7, a major upgrade, build tooling not the query engine) and minimatch via @shopify/ui-extensions (build tooling). Plan the Prisma 7 upgrade separately. API routes reviewed: every route that writes data has a permission check or a Shopify admin session; 3 helper routes (backfill, quote, order sync) have only the Shopify admin session and change nothing a staff member could not already do.
3. Render plan that does not sleep.
4. Email out of test mode (needs the review link, sender and BCC answers).
5. Run all pending migrations on the live database (latest: `20261220090000_order_notes`, `20261221090000_order_review`, `20261222090000_proforma_files`).
6. **Scope added and deployed 8 Dec (no approval asked for on the dev store):** `read_all_orders` is in `shopify.app.toml`; the dev store showed the permission screen "View orders: All orders". Still: set `SCOPES` on Render if it exists, and expect the same screen on the live CFS store. Original note: add the `read_all_orders` scope (without it the app sees only the last 60 days of orders). If the app is owned by a merchant organization in the Dev Dashboard: no approval, add the scope to `shopify.app.toml` and run `shopify app deploy`. If it is owned by a Partner organization: first Dev Dashboard > Apps > the app > Settings > Access requests > Read all orders > Request access, and wait for Shopify's approval. Then install the app on the live CFS store.

## 11. Suggested next steps (smallest first)

1. Ask the admin head the open questions (47 in `docs/questions-for-admin-head.pdf`); 37-42 unlock the automatic allocation.
2. Build **Store Price Update** and, if still used, **Revolut Orders** (both are plain reports).
3. Build the missing **Service Issue By Vendor** view if staff use it.
4. Decide which website-admin items (section 5 and 6) staff truly need; default is none.
5. Real-data tests (section 9), then the going-live list (section 10).
