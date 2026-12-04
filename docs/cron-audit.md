# Legacy scheduled jobs (cron): audit

Audited 4 December 2026 from the 161 cron files in the legacy site root (`CFSUK-main/`). I read the order, stock, delivery and email jobs closely and the rest by name only. **I could not see the server's crontab**, so which jobs actually run, and how often, is unconfirmed. Ask whoever hosts the old site for the crontab. Several files are test copies or switched off.

Legend: **Matters** = staff probably rely on it and the app needs an equivalent. **Check** = may matter, ask. **Skip** = website, feed or SEO work that stays outside the order app.

## 1. Order and stock jobs (Matters)

| Job | What it does | In the app |
|---|---|---|
| `cronAllocateFreeStockOrders` (1,218 lines) | Gives free stock to waiting order lines and sets the line status to Allocated From Stock (43). Sends mail. | Manual only (buttons built). Automatic version waits on questions 37-42. |
| `cronAllocateContainerOrders` (511 lines) | Gives container stock to order lines by container clearance and sets the status. | Same: manual only, automatic parked. |
| `cronInstockBalance` | Finds orders with a balance that are paid by Sage Pay or PayPal Express, where every open line is status 4 (Instock). Emails the customer a reminder to pay the balance, copied to customer service. Brand-specific sender and address (CFS, TFS...). | **Not built.** Instock Balance Due page exists (manual); the automatic reminder email does not. |
| `cronIncomingContainerAlert` | Emails staff (five addresses) a table of containers due in 2 days and 7 days. | **Not built.** Easy to add as a daily email or an alert on the Containers page. |
| `cronFurdecoAutoMarkOrders` | For orders from the last 3 days: if every line is a FurDeco-eligible product, the balance is 0, no white glove, and the postcode is not in Scottish or Lancashire/Cumbria areas, it moves the lines to the FurDeco van (6) and writes delivery history. | **Not built.** Needs the product list (a long id list in the file) and the postcode list. Ask whether it still runs. |
| `cronTNT_DeliveryEmailCustomer` | Asks TNT customers to pick a delivery day. The send line is commented out and the dates are from 2021. | **Dead.** Skip. |
| `tntOrderSchedule` / `tntOrderScheduleAction` | Customer link page that sets the TNT delivery date, status 38, and emails customer and deliveries. | Replaced by the delivery confirm page (built). |
| `cronTNTmarkOrderItems`, `cronAccessoriesCostForOrders` | A list of TNT items under £100; copies accessory cost into the cost columns. | Reporting only / data fix. Skip, but ask about the cost copy. |
| `cronSupplierCostUpdateOrderDetailsNew` | Refreshes supplier cost on order lines from the product. | **Check.** Cost values drive supplier reports. |
| `cronStatus` | Emails customers an expected-date update for orders in several statuses. | **Check.** The Expected Date email on the order page is manual. |
| `cronNotifyCustomerEmail` | "Notify me when back in stock": emails customers once a product is no longer out of stock, saves a CSV. | Website feature. Check whether Shopify back-in-stock or Klaviyo replaces it. |

## 2. Customer emails and marketing (Check)

| Job | What it does | Note |
|---|---|---|
| `cronTrustPilotInvitationEmail` | For orders with Review Eligible = Yes and review not yet sent and status Completed (6), BCCs the Trustpilot invite address and marks the review as sent. | The app's Review Eligible flow is manual. Question 3 and 33. |
| `cronAnniversaryEmails` | Order anniversary email with a 14-day coupon; a second email 7 days later. | Marketing. Klaviyo could do it. |
| `cronSampleBlindsCustomerMail` | Follow-up for sample blind orders (SCFS numbers, no payment) after 3 days. | **Check** if sample orders still exist. |
| `cronBoxDayMail` | Boxing Day enquiry mail; sending is commented out. | Dead. |
| `paypal_report_cron` | Daily 06:00 email of yesterday's PayPal orders to accounts. | The Paypal Orders page covers the data. An emailed copy is optional. |
| `cron_report_mail` | One line. | Dead. |

## 3. Pushes to other systems (Check)

| Job | What it does |
|---|---|
| `cronKlaviyoCreateOrders`, `...Fulfilled...`, `...Canceled...`, `...Refunded...` | Send Placed Order, Fulfilled, Cancelled and Refunded events to Klaviyo. Shopify's own Klaviyo integration probably replaces all four once orders live in Shopify. Confirm. |
| `revolut_shipping_push_cron` | Sends yesterday's delivery bookings (tracking number per van or carrier) to Revolut's Update Order API. **In dry-run mode**, never went live. Part of the Revolut question. |
| `cronCfsToTfsDataCopy`, `cronTFS_To_CFSDataCopyByBrand` and similar | Copy product data between CFS and TheFurnShop databases. Belongs to the hub or migration plan, not the order app. |

## 4. Product, price, stock-on-website and feeds (Skip for the order app)

About 110 jobs: Google, Facebook, Bing, Twitter, ManoMano and other feeds; price rounding and alerts; display order of products; Shopify product and stock sync (`shopify_stock_sync_cron`, 976 lines); supplier stock updates (BandS, Richmond, Gillmore, Shankar, Indian hub); delivery-time text on products by due date and brand lead time; mark items out of stock or inactive; SEO text generators; image path fixers; Black Friday updates; marketing metrics. They run the website and catalogue. They matter only if the website keeps running from the old database; with products in Shopify, Shopify's own tools replace most. One that touches orders indirectly: the delivery time text shown on product pages comes from due dates and brand lead times.

## 5. Hidden behaviour to remember

1. The two allocation jobs also **change order line status**; the manual buttons do not. This is questions 37-42.
2. The balance reminder only goes to **Sage Pay and PayPal Express** orders, and only when every open line is Instock.
3. Container alerts go to five named addresses, including a personal Gmail (`prvnupdy`). Many jobs copy that Gmail. It acts as a hidden monitoring inbox; staff may rely on those copies.
4. FurDeco marking is automatic when rules match, so some orders reach the FurDeco list without anyone choosing it.

## 6. Suggested order of work

1. Get the server crontab (what runs, how often, since when).
2. Build the **balance reminder email** (`cronInstockBalance`) as a button first, automatic later. Needs the email wording and sender (questions 3, 33).
3. Add the **incoming container alert** (daily email or a "Due in 7 days" strip on Containers).
4. Decide **FurDeco auto-marking** (needs the product and postcode lists).
5. Confirm Klaviyo, Trustpilot and Revolut with the admin head and decide each.
6. Leave section 4 to the website and Shopify.

## 7. Questions for the admin head (added as 43-47)

- Which of these jobs are really running today? (Please send the crontab.)
- Should the balance reminder email go out by itself for Instock orders? Who gets the copy?
- Who should receive the 2-day and 7-day container alerts?
- Does FurDeco auto-marking still run? Where is the product list kept?
- Does Klaviyo get orders from Shopify directly after the move, or must we push events?
