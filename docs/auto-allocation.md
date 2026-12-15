# Automatic stock allocation (the two old cron jobs)

Built 5 December 2026 from `cronAllocateFreeStockOrders.php` and `cronAllocateContainerOrders.php`. **Off until you switch it on** (below).

## What each job does

**Free stock job** (every brand except HUMZ). Looks at order lines in statuses 1, 3, 51, 12, 57, 10, 35, 16, 43, 5 that have a product code (not Insurance, not return orders starting R). Gives free stock of the same product code, oldest first:
1. the exact unit named in the line title (for example "- FSS15756"), whatever its brand;
2. stock of the line's own brand. A clearance line (its name says "Clearance") takes the same product from any brand. Clearance is not a vendor: any vendor's item can be put on clearance after a customer cancels it.
Result: fully covered = **43 Allocated From Stock**, part covered = **5 Part Order In Stock**, no stock = nothing changes. A line already at 43 is skipped (no repeat history).

**Container job** (HUMZ only). Looks at lines in statuses 1 and 3. Gives container stock of the same product code: containers that have arrived (date up to today) first, then the soonest still to come.
Result: nothing in any container = **57 Due In Stock**; short = **5**; all from arrived containers = **43**; all from containers still to come = **40 Container Stock**; mixed = **5**.

Stock is given with the same functions staff use on the order page, and the status is saved in the order's status record and history under the name "FreeStock Auto" or "Container Auto", with the reason as the note.

## Switching it on (Render)

1. Environment variables on the web service: `CRON_SECRET` (any long random text) and `AUTO_ALLOCATE_SHOPS` (the shop domain, for example `cfs-uk.myshopify.com`; several separated by commas).
2. A timer every 20 to 30 minutes: a Render Cron Job (or any pinger) running
   `curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://<your-app>.onrender.com/api/cron/allocate`
3. First, try it with `?dry=1` on the end: it lists what it would do and changes nothing.

With no `CRON_SECRET` or no shop named, the route does nothing. Shops in `READ_ONLY_SHOPS` cannot be written to, so their status saves fail safely.

## Timer through GitHub (free alternative to a Render cron job)

`.github/workflows/auto-allocate.yml` calls the route every 30 minutes. In the GitHub repository: Settings > Secrets and variables > Actions: add the secret `CRON_SECRET` (same as on Render) and the variable `APP_URL` (`https://cfs-order-status-panel.onrender.com`). Test from the Actions tab: Auto allocate stock > Run workflow (leave "Dry run" ticked). GitHub may start a run a few minutes late, and the timer must be on the default branch (main).

## Differences from the old jobs (please check)

- **Clearance:** decided by the line name ("Clearance"), not by a vendor. The old "use clearance-brand stock first" step is not copied, because free stock rows carry no clearance marker here.
- **New orders** get status **Payment Process (1)** on every line when they arrive (shops named in `AUTO_ALLOCATE_SHOPS`), so the jobs pick them up. Lines of older orders with no status are still not looked at.
- **Not copied:** the old email report; turning off the website's clearance product listing when a unit runs out (that was on the website, not in this app); the "display item" exclusion (no such flag here); the per-variant "required quantity" on the container job (every item counts as 1).
- The container job used India time for "today"; this uses UK time.

## Daily container alert (added 8 December 2026)

The old `cronIncomingContainerAlert` job. Once a day the app queues an email, "Container Date : dd/mm/yyyy", with a table of containers due in 2 days and another for 7 days (nothing is sent for a day with no containers). The email worker sends them, so `MAIL_MODE` and the test allow-list still apply.

- **Who gets it:** the addresses typed on the **Settings** page under **Alert and copy email addresses** (Container alert). Nothing is built into the code: with no address saved, no alert is sent. Needs `MAIL_FROM_ADDRESS` on Render.
- **Timer:** `.github/workflows/container-alert.yml` calls `/api/cron/container-alert` at 07:00 every day (same `CRON_SECRET` and `APP_URL` as the allocation timer). It runs for the shops in `AUTO_ALLOCATE_SHOPS`.
- Running it twice the same day sends nothing extra.

## Daily balance reminder (added 8 December 2026)

The old `cronInstockBalance` job. An order is chased when it still owes money, is not cancelled, and every open line (ignoring Completed, Deleted, Order Failed, Awaiting V12 Approval, Awaiting Payment) is In Stock. The old job also required the payment method to be Sage Pay or PayPal Express; those no longer exist in Shopify, so every payment method is included.

- **Email:** the old "Gentle Reminder: Balance Payment" wording, with Shopify's own payment link (`paymentCollectionDetails.additionalPaymentCollectionUrl`). If Shopify gives no link, the email asks the customer to contact us.
- **Who gets it:** the customer, plus a copy to the brand's customer service address and the **Balance reminder copy** addresses typed on the Settings page (none saved: customer service only).
- **How often:** an order is reminded at most once every 7 days by the automatic job (the old job repeated on every run). The button on the order page always sends.
- **Timer:** `.github/workflows/balance-reminder.yml` calls `/api/cron/balance-reminder` at 08:00 every day, same `CRON_SECRET`, `APP_URL` and `AUTO_ALLOCATE_SHOPS` as the others. The email worker sends, so `MAIL_MODE` and the test allow-list apply.


## New order first status (8 Dec 2026)
Every new order's lines get Payment Process (status 1) from the orders/create webhook, for every shop. It no longer depends on `AUTO_ALLOCATE_SHOPS`. Only the repeat-TNT mark still waits for that setting.


## At once after Process Order (15 Dec 2026)
As in the old system, pressing **Process Order** now also runs both jobs for the processed orders straight away (`POST /api/allocate-order`), so a container or free stock line becomes Allocated From Stock (or Container Stock, Due In Stock, Part Order In Stock) without waiting for the 30-minute timer. It only runs for shops in `AUTO_ALLOCATE_SHOPS`. If the timer happens to be running at that moment, it does nothing and the timer picks the order up. A failure here is not shown to staff; the timer is the backup.
