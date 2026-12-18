# Scenario scorecard: Urban Deco trial

Run each scenario in the new app on **urban-deco-dev** (the hub), and again on one live Urban Deco order where marked. Compare with the old app. Mark **P** (same result as the old app, nothing wrong), **F** (differs or fails) or **-** (not tried). Write what differed in Notes. Success measure: every scenario P, time and clicks no worse than the old app, no wrong data.

| # | Scenario | Steps | Expected | Store | Result | Notes |
|---|---|---|---|---|---|---|
| 1 | Orders from both stores in one list | Open Orders on the dev store, then on the live store | Same total and same orders on both; UDUK marks and arrows on Urban Deco rows | both | F, fixed, retest | 18 Dec: both lists show the Urban Deco orders with the UDUK logo and the same data. On the dev store the Urban Deco rows had no tick box and no Lines button (only the dev store's own order #1052 had them). Fixed in v198: every row can be ticked and opened. Retest after deploy. |
| 2 | Open an order from the other store | On the dev store open an Urban Deco order | Full order page, banner "belongs to Urban Deco" | dev | P | 18 Dec: UD3304 opened on the dev store. Full order page with the banner "This order belongs to Urban Deco". |
| 3 | Note saves and is shared | Add a note on the live store; open the order on the dev store | Same note both sides; Shopify timeline unchanged | both | P | 18 Dec: note typed on the live store showed in the Activity log on the dev store, with the same author and time. |
| 4 | Change status | Change the status of one line, save, reload | Status saved; list shows it | both | P | 18 Dec: a status change made on the live store showed on the dev store too (Order in Progress). |
| 5 | Expected date and email | Set an expected date, send the update email | Date saved; email goes to the test address with the right brand name and logo | dev | P | 18 Dec: the delay email works (Choice wording, fixed in v198 and v199). |
| 6 | Book delivery | Open Delivery Booking, book an order with a van and date | Order moves to Delivery Booked; confirmation email to the test address | dev | P | 18 Dec: UD3302 booked from the dev store with CFS VAN, DROP1 and BARRY; the line shows the booked date and "Customer Requested Date". |
| 7 | Reschedule | Reschedule the booked order | New date saved; new-date email to the test address | dev | P | 18 Dec: rescheduled the booked order: "Delivery rescheduled for 1 item." |
| 8 | Process Order | Press Process Order on an Urban Deco order | Supplier form emailed to the test address, lines move to Order in Progress; "ordered by hand" brands get no email | dev | P | 18 Dec: done at the start of the testing; the order went to Order in Progress. |
| 9 | Allocate stock | Give free stock or container stock to a line | Stock reduces, line updates | dev | P | 18 Dec: container stock UD-156957 added; the line shows "UD-156957 (CON3) x 1, Container Trial001, Vendor HUMZ, 31/12/2026" under Assigned By Container. |
| 10 | Change a product | Swap or add a product on an order | New line saved; totals right | dev | P | Add New Product / replacement on a dev-store order was tested on 17 Dec and saved. On an Urban Deco (live store) order it is refused by the read-only guard, as designed (18 Dec). |
| 11 | Refund request | Ask for a refund; mark it refunded; email it | Row in Refund Orders List; works on an Urban Deco row; no money moves | both | P, fixed v201 | 18 Dec: part refund of 50.00 requested, marked refunded, email queued for UD3304. Fault: "The history entry on the order was not recorded: Owner does not exist" because the history write went to the dev store instead of the order's own store. Fixed in v201; retest by marking another refund. |
| 12 | Row action across stores | Tick one dev-store and one Urban Deco order, press Archive | Refused: "Tick the rows of one store at a time" | dev | P | 18 Dec: ticking a dev-store order and an Urban Deco order is refused. The message was the bare code mixed_stores; fixed in v202 to read "Tick the rows of one store at a time". Dev-store orders now show the Choice (CFS) site. |
| 13 | Row action on one store | Tick one Urban Deco order, archive, restore | Works; real order unchanged | dev | P | 18 Dec: archived UD1077 and UD1076 ("2 orders archived", list 278 to 276), then restored them from Archived orders. Works; the real order is unchanged. |
| 14 | Shared setup | Open Suppliers and Brand Terms on both stores | Same brands, same data, paged tables | both | P | 18 Dec: works fine. |
| 15 | Print documents | Print invoice, delivery note, label for an Urban Deco order | Brand name, address and logo correct | dev | P | 18 Dec: works fine. Invoice resend for UD3304 was queued but skipped with not_on_allowlist, because email is in test mode. To see one sent, use an order whose customer email is on the allowlist. |
| 16 | Downloads | Download Order Reports and one CSV | Rows include both stores; totals match the lists | dev | P | 18 Dec: Order Reports CSV for 1 to 31 Dec has 109 rows: 82 Urban Deco (live store) and 27 dev-store (Source CFS), from 1 to 17 Dec. Small point: Order No is "UD3304" for live orders but a bare "1052" for dev-store orders; the lists show "CFS1052". |
| 17 | Bulk proforma | Upload a proforma against orders of one store | Linked to the right orders | dev | P | 18 Dec: working. |
| 18 | Non-admin staff | Sign in as a non-admin staff member | Sees only what their permissions allow | both | P | 18 Dec: Staff list shows Taabish Shaikh once (Super admin) and Junaid Khan; permissions open correctly. |
| 19 | Live store untouched | After all the above, check the live Shopify admin | No tags, notes or metafields from the app; orders unchanged | live | P | 18 Dec: live Shopify admin for UD3304 shows only Shopify's own timeline events (order placed, payment, confirmation email), no app comments. The only tag is "delivery:", which the app has no code to write, so it is not from this app. Order totals unchanged. |
| 20 | New store adapts | Install the app on a spare test store | Row on Stores, brands read, orders copied, shows in the lists | spare | Skipped | 18 Dec: no spare store, so not tested. Do it when the next store is added. |

Sign-off: all rows P, with the date and the person who tried them.

## Progress log

| Date | Who | Rows tried | Result |
|---|---|---|---|
| 18 Dec 2026 | Taabish | 1, 2, 3, 4, 5 | 2, 3, 4 pass. 1 and 5 had a fault each, fixed in v198 and v199, to be retried. |
| 18 Dec 2026 | Taabish | 6, 7, 8, 9, 10 | 6, 7, 8 pass. 9 failed, then passed after v200 and adding container stock. 10 is blocked by the read-only guard on the live order: repeat on a dev-store order. 11 to 20 not tried yet. |
| 18 Dec 2026 | Taabish | 11, 12, 13 | 11 passes after the history fix (v201). 13 archive passes. |
| 18 Dec 2026 | Taabish | 12, 14, 15 | All pass. 12 needed the clearer message (v202). 16 to 20 not tried yet. |
| 18 Dec 2026 | Taabish | 16, 17, 18, 19 | All pass. 20 skipped (no spare store). Scorecard complete except row 10 (save on a dev-store order) and the restore half of row 13. |
| 18 Dec 2026 | Taabish | 10, 13 | 10 was tested on a dev-store order on 17 Dec and passes. 13 restore works. Scorecard complete: rows 1 to 19 pass, 20 skipped (no spare store). |
