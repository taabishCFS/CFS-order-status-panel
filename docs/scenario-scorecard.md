# Scenario scorecard: Urban Deco trial

Run each scenario in the new app on **urban-deco-dev** (the hub), and again on one live Urban Deco order where marked. Compare with the old app. Mark **P** (same result as the old app, nothing wrong), **F** (differs or fails) or **-** (not tried). Write what differed in Notes. Success measure: every scenario P, time and clicks no worse than the old app, no wrong data.

| # | Scenario | Steps | Expected | Store | Result | Notes |
|---|---|---|---|---|---|---|
| 1 | Orders from both stores in one list | Open Orders on the dev store, then on the live store | Same total and same orders on both; UDUK marks and arrows on Urban Deco rows | both | | |
| 2 | Open an order from the other store | On the dev store open an Urban Deco order | Full order page, banner "belongs to Urban Deco" | dev | | |
| 3 | Note saves and is shared | Add a note on the live store; open the order on the dev store | Same note both sides; Shopify timeline unchanged | both | | |
| 4 | Change status | Change the status of one line, save, reload | Status saved; list shows it | both | | |
| 5 | Expected date and email | Set an expected date, send the update email | Date saved; email goes to the test address with the right brand name and logo | dev | | |
| 6 | Book delivery | Open Delivery Booking, book an order with a van and date | Order moves to Delivery Booked; confirmation email to the test address | dev | | |
| 7 | Reschedule | Reschedule the booked order | New date saved; new-date email to the test address | dev | | |
| 8 | Process Order | Press Process Order on an Urban Deco order | Supplier form emailed to the test address, lines move to Order in Progress; "ordered by hand" brands get no email | dev | | |
| 9 | Allocate stock | Give free stock or container stock to a line | Stock reduces, line updates | dev | | |
| 10 | Change a product | Swap or add a product on an order | New line saved; totals right | dev | | |
| 11 | Refund request | Ask for a refund; mark it refunded; email it | Row in Refund Orders List; works on an Urban Deco row; no money moves | both | | |
| 12 | Row action across stores | Tick one dev-store and one Urban Deco order, press Archive | Refused: "Tick the rows of one store at a time" | dev | | |
| 13 | Row action on one store | Tick one Urban Deco order, archive, restore | Works; real order unchanged | dev | | |
| 14 | Shared setup | Open Suppliers and Brand Terms on both stores | Same brands, same data, paged tables | both | | |
| 15 | Print documents | Print invoice, delivery note, label for an Urban Deco order | Brand name, address and logo correct | dev | | |
| 16 | Downloads | Download Order Reports and one CSV | Rows include both stores; totals match the lists | dev | | |
| 17 | Bulk proforma | Upload a proforma against orders of one store | Linked to the right orders | dev | | |
| 18 | Non-admin staff | Sign in as a non-admin staff member | Sees only what their permissions allow | both | | |
| 19 | Live store untouched | After all the above, check the live Shopify admin | No tags, notes or metafields from the app; orders unchanged | live | | |
| 20 | New store adapts | Install the app on a spare test store | Row on Stores, brands read, orders copied, shows in the lists | spare | | |

Sign-off: all rows P, with the date and the person who tried them.
