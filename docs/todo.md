# To-do list

Updated 8 December 2026. This is the short working list. The full audit of the old admin is in `pending-items.md`, and the open questions are in `questions-for-admin-head.md`.

Done and no longer listed: all pending commits pushed and deployed, migration `20261225090000_notify_emails` run, alert and copy addresses typed on Settings.

## B. Test-store clean-up
- [ ] Switch the dev store's capture method back to "Automatically at checkout" (Settings > Payments > Payment capture method). It was set to Manually on 8 Dec for the part-payment test.
- [ ] Cancel order #1045 (unpaid duplicate of #1046), if not needed.

## C. Needs live checking
- [ ] Order #1046 in the app: Subtotal £999.96 and Balance £330.49 on the order page; Save PDF shows Amount Paid £330.49 and Balance Due £330.49. Capture the remaining £330.49 and check the two lines disappear.
- [ ] Add New Product / Replacement on a real order: greyed row, same discount percent, new line at Payment Process
- [ ] Suppliers page: import `C:\Users\Admin\Downloads\suppliers_import.csv` (72 suppliers), then download the list and compare
- [ ] Process Order: the ORDER FORM shows first; send one to the Supplier test address and check the email arrives (the email does not match the form yet)
- [ ] Revolut Orders (the payment gateway name must contain "revolut") and Service Issue By Vendor.
- [ ] Containers due-soon list and the container alert email.
- [ ] Send balance reminder on #1044 (needs the user's OK). Check the Emails list and the pay link.
- [ ] Bulk proforma upload with a real file (test file: `C:\Users\Admin\Downloads\Test-Proforma-Duke-Beds.pdf`). The file picker needs the user.
- [ ] Download the Instock CSV and the FurDeco file in a real browser; print several delivery notes at once.
- [ ] The ✖ remove in the Assigned By box and a real assign from the stock pop-up.

## D. Waiting on answers (11 open questions)
- [x] 1-2 suppliers (answered 8 Dec; sheet to be loaded once at go-live)
- [ ] 1 Xero codes
- [ ] 2-4 weights, 20Kg TNT orders, empty FurDeco columns
- [x] 5 greyed-out rows (built: Add New Product and Replacement)
- [ ] 6-10 shop and POS
- [ ] 11 which cron jobs run
- [ ] Area page: needs the old area list (lives only in the old database `area_master`): screenshot, paste or export

## E. Small build items
- [ ] Strikethrough for cancelled container allocations in the Assigned By box (the app removes them now)
- [ ] Weight, volume and boxes per order line (needs question 2)
- [ ] Auto-allocation: check the clearance brand name and lines with no status
- [ ] Order page tidying: empty space in the left column (Emails list names done 12 Dec)
- [ ] Import SO & Expected Dates (parked)
- [ ] Admin Login Activity (not built)
- [ ] Online Order / Store Order list: ask what staff use it for

## F. Bigger projects
- [ ] Support tickets panel (design in `support-tickets-design.md`; all questions answered; build when asked)
- [ ] Shop, POS and CFS hub for the other brands (Shop Orders, Pay by Card, Pay by Cash, Shop Delivery Booked; see `cfs-hub-plan.md`)
- [ ] Productise as an order system for other businesses

## G. Going live
- [ ] Check the whole app as a non-admin staff member (permissions)
- [ ] Move Render off the sleeping plan
- [ ] Put the configurator on a paid instance (should stop the "Configuration is unavailable right now (timeout)" message on the order page; check after the change)
- [ ] Set `SCOPES` on Render to include `read_all_orders`; set the `TRUSTPILOT_INVITE_EMAIL` fallback
- [ ] Take email out of test mode (needs the review link, sender and BCC answers)
- [ ] Run all pending migrations on the live database
- [ ] Finish the security pass and `npm audit`; later, the Prisma 7 upgrade
