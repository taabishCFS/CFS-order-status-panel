# Order page in the legacy layout, opened in its own window: plan

Status (4 Dec 2026): **the standalone window is DROPPED.** The user decided that if the legacy layout can be matched inside Shopify, a window outside Shopify is not needed. Built inside Shopify: layout, Internal Notes with files, email composer, Review Eligible, activity log, legacy button colours. Server-side reads and saves (old step 2) and the standalone sign-in (old step 3) are NOT being built; they belong to the CFS hub plan (`docs/cfs-hub-plan.md`) if Urban Deco orders are ever worked from the CFS admin. Remaining here: order links open in a new tab (still the embedded app), bulk supplier proforma upload, and the list pages without the Store dropdown.

Original status: plan only, written 3 December 2026.

## 1. What the user asked for (3 Dec 2026)

1. The Order Details page must match the legacy CFS order page exactly (four reference screenshots, 3 Dec 2026): order number with the print buttons beside it, then billing and shipping side by side, Process Order and Supplier Invoice Update on the right, and so on down the page.
2. Order lists (Orders, Orders by Brand and the other list pages) must not have a Store dropdown. Orders of every brand show together in one window; the Site column says which brand.
3. On the Orders and Orders by Brand lists, tick several orders and upload one supplier proforma invoice for all of them. It must then show on each order's own page.
4. An order opens in its own browser window outside Shopify, like the Urban Deco stock tool (`urban-deco-stock-update.onrender.com`), with the legacy look.

**Decision (user, 3 Dec 2026): option 2.** Only the order page is standalone. The rest of the app stays inside Shopify's admin and moves over later, one page at a time.

## 2. How the stock tool does it (read from its code)

A small separate website: its own server and Shopify app (`embedded = false`), pages served as plain HTML from its own address, a one-time Shopify connection per store, token kept on the server. It has **no staff login**: anyone with the link can use it. We do not copy that part. Order data needs a real sign-in.

## 3. Design

**Standalone order page.** Same server and database as today, no new app. A new route `/o/:store/:orderId` (final name to settle) served outside Shopify's frame, in plain HTML and CSS in the legacy style (not Polaris). Shopify's `embedded = false` setting is per app, so the way to do this for one page is:
- Keep the app embedded for all other pages.
- Give the order page its own sign-in: "Sign in with Shopify" (the store's staff account), which gives a session cookie and the same verified staff identity the app uses now. Staff sign in once per browser.
- Clicking an order number in any list opens that address in a new tab.

**Saves and reads go through the server.** The page cannot use the browser's direct Shopify access (it only exists inside the admin). So the order page's reads (`app/ui/orderDetail.ts`) and writes (status, tags, history) move to server routes that use the **order's own store** and its saved key. This is steps 3 to 5 of `docs/cfs-hub-plan.md`, and it is also what lets Urban Deco orders open.

**Order of work**
1. **Layout first, inside Shopify** (CFS orders only): rebuild the order page in the legacy arrangement. Boxes that already save through our server just move. Cheap, safe, and reused later.
2. **Server-side reads and saves** for the order page: status, tags, history, then the rest; read-only lock kept for Urban Deco.
3. **Standalone shell:** sign-in, page frame, the new route, order links open in a new tab.
4. **All-stores lists:** remove the Store dropdown; merge all brands; Site column shows the brand; order links open the standalone page.
5. **Bulk supplier proforma upload** (needs the files design below).
6. **Other pages move across** one at a time (optional, later).

**Layout map (from the screenshots)**

| Area | Content |
|---|---|
| Top bar | Order number; Save PDF, Exc VAT Inv., Inc VAT Inv., Print Delivery Note (+ Delv. Notes Log link), Resend Inv., Print Label, Print Ret. Label |
| Left | Billing address (edit, save), Order information (date and time, status, payment), Session and journey (IP, session ID) |
| Middle | Shipping address, Review Eligible, Customer Order Instructions, Order/Delivery Instructions (prints on delivery notes) |
| Right | Process Order & Chase Up; Supplier Invoice Update; Expected date and customer update; Book delivery (brand, driver, van, drop, slot; Book & Email, Book & Save, Reschedule); Payment & Refund and Transaction History; Tracking update |
| Full width | Order Status Updates (status, Email/Save, history); items table; Delivery Confirm, Not Confirm, Add to Accounts; Replacement, Add New Product |
| Bottom left | Internal Notes with file drop; Email with templates and SEND; Damage Items; Delivery record |
| Bottom right | Totals; Update Delivery & Services; Payment/Refund history and download; activity log |

**Already built (reuse):** items table, totals, history, Book Delivery box, Process Order, supplier invoice box, damage items, services, email templates and send, configuration, contact and address edit, delivery confirm. **To build:** Review Eligible, session and IP block, Internal Notes with file attachments, Print Label and Print Ret. Label, Delv. Notes Log link, activity log in the legacy form.

**Bulk proforma upload.** Tick orders (or lines on Orders by Brand), press **Upload supplier proforma**, choose one file. The file is stored in Shopify Files (as damage photos are) and linked to each ticked order (or line); the Supplier Invoice Update box on the order page lists it with a download link. New table for the links (shop, order, line, file id and url, uploaded by, date, note). Optional invoice number and amount per order if the answer to question 3 says so.

## 4. Risks

- **Sign-in outside Shopify is the main security point.** Use Shopify's own OAuth sign-in, short-lived cookie, secure and HTTP-only, the same permissions as today. No shared password, never an open link.
- **Moving the saves** touches every status change. Roll out with the old path kept until the new one is proven (hub plan step 4).
- **Legacy "exact match"** means a different look from the rest of the app until the other pages move across. Accepted by choosing option 2.
- **Render free plan sleeps** (about 30 seconds to wake); a standalone window makes this more visible. Consider the paid plan before going live.

## 5. Not part of this plan

Support tickets, POS, TheFurnShop import, productising. See `docs/cfs-hub-plan.md` for the multi-store steps this plan depends on.

## 6. Answers (user, 3 Dec 2026)

1. **Scope of the legacy look:** order page first, then the other pages are converted one by one.
2. **Proforma:** sometimes **one file for several orders, attached to several order lines** (pick lines on Orders by Brand, which lists lines). So the link is per **line**, and one uploaded file can be linked to many lines across many orders. Whether an amount and invoice number are typed per line is still to confirm (default: file only, plus the existing invoice number, date and amount fields on the line, untouched).
3. **Print Label:** the legacy `print_label.php` page (sample: `Order _ CFS337841.pdf`). It is a plain printable **Shipping Address** card, not a courier label: Order No, Name, Address (two lines), City, County, Country, Postcode, Phone. **Print Ret. Label** (`print_return_label.php`) is the same kind of printable page: heading "Return Label - <type> (<order no>)" (type such as Free Stock), then a table of the ticked lines (product name, attributes, Qty). Both print from the browser; no courier account or barcode.
4. **Review Eligible:** once an order is delivered the customer becomes review eligible; staff then send the review email by hand (the dropdown flags eligibility, "Review Email Send?" shows whether it went). The Trustpilot link question stays open in the questions document.
5. **Session and IP block:** fine to stay blank when Shopify does not provide them.

## 7. Still open

- Does each proforma line also need an amount and invoice number typed at upload, or only the file? (Default: file only.)
- Which return label types exist besides Free Stock (the legacy page takes `type_of_return_label`)? (Default: a choice box with Free Stock, Supplier return, Other, editable later.)
