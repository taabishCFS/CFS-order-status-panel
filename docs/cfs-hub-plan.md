# CFS hub: plan (ready to start when told)

Status: **plan only, nothing built.** Written 3 December 2026. Start only when the user says so. Current focus stays the CFS migration.

## 1. What we are building

One app, with the CFS store as the **hub**. Staff sign in once, to the CFS admin, and work the orders of every sister brand from there:

- **CFS** (Shopify, the hub itself).
- **Urban Deco** (Shopify, live; two addresses for one store: `urbandecouk.myshopify.com`, `b3ab82-4.myshopify.com`).
- **TheFurnShop** (not on Shopify yet, moving soon).

Each brand gets its own tab or filter, and there is one combined view. Everything the legacy admin does (statuses, stock and containers, delivery, returns, supplier ordering and payment, reports) works on any brand's orders. Later this may be sold as an outsourced order and inventory system, so nothing should be hard-wired to CFS.

## 2. Where we are today (checked 3 Dec 2026)

- **Data:** 40 tables all carry a `shop` column, so several stores' rows can live side by side. Urban Deco's 10 test orders are already saved this way.
- **Webhooks:** orders arrive by Shopify's order notifications (`/webhooks/orders`), one store at a time, saved under that store's name.
- **Server routes:** 75 routes read or write using `session.shop`, the store the person opened the app from. That is the main assumption to change.
- **Browser saves:** the order page's status, tags and history archive are written **straight from the browser to the store the person is in** (`extensions/cfs-order-status/src/store.ts`, `tags.ts`, `archive.ts`). `app/ui/orderDetail.ts` (the order page's read) and the Refund link in `RefundsPage.jsx` also go direct. From the CFS admin these would hit CFS, never Urban Deco.
- **Already built for this:** `READ_ONLY_SHOPS` lock (the server refuses any Shopify change for listed stores, the browser checks a flag), a "Fetch 10 newest orders" button, and a view-only **Store** filter on the Orders list (`app/orders/store-scope.server.js`).
- **Permissions:** one tick-list per staff member for the whole app, which suits the hub (one set of staff).
- **App scopes:** `read_orders, write_orders, write_order_edits, read_products, write_app_proxy, read_files, write_files`. Installing on each sister store grants these per store.

## 3. Decisions to make before building

| # | Decision | Our suggestion |
|---|---|---|
| 1 | Do brands share stock (one pool) or keep their own? | Own stock per brand to start; a "brand" column on Free Stock, SBTS and Containers. Ask the admin head. |
| 2 | Are Urban Deco's changes written back to its Shopify store, or kept only in the app? | Written back through the server once a brand is switched to "live". Keep the read-only switch for testing. |
| 3 | Do staff of other brands ever sign in to their own admin? | No: hub only. Their admins just send orders in. |
| 4 | Order numbers: CFS and UD both have order #1038-style names. | Always show brand + number (UD3233); search by brand. |
| 5 | TheFurnShop before it is on Shopify. | Either wait for migration, or a timed import (every 5 to 10 minutes) into the same tables. Decide when its data source is known. |
| 6 | Reports (Xero, Marketing Sales, Power BI) per brand or combined? | Per brand by default, with an "all brands" option. |

## 4. Steps (each can ship alone, in this order)

**Step 0, groundwork (small).** A `Store` setting per shop: brand name, site code (CFS, UD), `readOnly` (replaces the environment variable), whether it is live. A tiny "Stores" page to see them. Fill the **Site** column from it.

**Step 1, install and receive.** Install the app on each sister store (Urban Deco is already done). Check webhooks arrive and the offline access token is stored for each. Add a health check: "last order received at" per store, and an alert if a store goes quiet.

**Step 2, lists across stores.** Make every list take a store scope, as the Orders list does now: Orders by Brand, Delivery Booking and Booked, Balance Pending, Date Lapsed, Returned Items, Supplier Chaseup, Credit Notes, Clearance, Damage, Service Issues. A brand tab at the top of the hub. Reports get a brand choice. (About 75 routes to review; most are a one-line change to read the scope instead of `session.shop`.)

**Step 3, order pages from the app's own copy.** Replace the browser's direct read in `orderDetail.ts` with a server read by store and order, so any brand's order page opens from the hub. This step needs the mirror to hold everything the page shows (addresses, discounts, taxes, transactions); anything missing is added to the mirror first.

**Step 4, saves through the server.** Move the status, tag and history writes from the browser to server routes that use the **order's own store** and its saved key. Once this is done:
- the browser's `shopify:admin` direct calls are gone (also the Refund link and the extension block's writes);
- the read-only lock is one server check;
- the hub can change an Urban Deco order and the change lands in the real Urban Deco store.
This is the biggest and riskiest step: it touches how every status change is saved. It needs a careful rollout (CFS first, with the old path kept until the new one is proven).

**Step 5, actions on other stores.** Order edits, address and email changes, refunds, damage photos and service-issue photos, delivery confirmation, emails (right brand's templates and sender, already keyed by site). Each action already goes through the server, so mostly this is passing the store through and using that store's key and files.

**Step 6, stock and suppliers per brand.** Free Stock, SBTS, Containers and allocation work with a brand. Supplier orders, chase-ups and payments by brand. Depends on decision 1.

**Step 7, TheFurnShop.** Either install once it is on Shopify (same as Step 1), or build the timed importer first.

**Step 8, productising (only if selling it).** Separate sign-in and company per customer, billing, onboarding, data separation checks. Not part of the hub work.

## 5. Risks and how we handle them

- **Writing to a live store by mistake.** Keep the read-only lock until a store is explicitly marked live. Test with Urban Deco read-only first, then switch on.
- **A save going to the wrong store.** Every save takes the order's store from the order record, never from the signed-in store. Tests for this in Step 4.
- **Webhook gaps.** A timed re-check (Render cron job) that re-reads recent orders per store as a safety net; the free Render plan sleeps, so use a paid plan or a cron job.
- **Permissions across brands.** One tick-list covers all brands to start. If a person should only see one brand, add a per-brand tick later.
- **Rate limits.** Shopify limits calls per store; with several stores each has its own limit.
- **Scale of change.** Roughly 75 routes and two direct-write paths. Steps 2 and 3 are mostly reading; Step 4 is the risky one.

## 6. What the admin head or owner must provide

Answers to decisions 1 to 6, the install links or staff access for each sister store, TheFurnShop's migration date, and which brand each existing report and email belongs to.

## 7. Suggested order if only part is wanted

- **Just to test Urban Deco's real orders in the hub:** Steps 0, 3 and a read-only version of Step 4 (no writes). Smallest useful slice.
- **To run Urban Deco from the hub:** Steps 0 to 5.
- **To run the whole group:** all of Steps 0 to 7.
