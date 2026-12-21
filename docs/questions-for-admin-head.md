# Questions still open

Updated 21 December 2026. Answered by: ____________________ Date: ____________

Only questions that are still open are listed here. The answered ones, and what we did about each, are in `docs/questions-answered.md`.

## Left for later (from the first list)

1. **Xero account codes:** Please list every Xero account code used and what decides which one an order gets (brand, product type or payment method). Is the tax type "20% (VAT on Income)" still right?

## Delivery weights, volumes and tracking

2. **Where weight, volume, tracking number and boxes are entered:** In the old system these were typed on each order line (number of boxes, volume in CBM, packaging weight) and the TNT tracking number was added later. Who enters them, and when: when the product is set up, when the order is placed, or when it is booked with the carrier? Is the weight and volume the same every time for a product code, or different for each order? Please send a sample of where they are kept today (a spreadsheet is fine). The new app holds none of these yet, so we need this to add the fields.
3. **20Kg TNT Orders:** The old page lists items for the 20Kg TNT service. Which items belong on it (a weight limit, or certain brands or couriers)? Is this page still used? We cannot build it until the weights above exist.
4. **FurDeco booking file, empty columns:** The new FurDeco file leaves Parts, Cube, Weight (KG), Delivery Instructions and Other Instructions empty. Does FurDeco reject rows without them, or are they filled in by hand after downloading? Which of them must be filled in for FurDeco to accept the file?
5. **Greyed rows for other staff:** In the old order lists some rows were greyed out for certain staff. What did the grey mean (an order someone else is working on, a locked order, a status)? Who should see it greyed?

## The shop and Point of Sale (new, 3 December)

Point of Sale is Shopify's till for selling in person. The shop sells almost everything. These questions decide how shop sales and shop staff fit in.

6. **Taken away or delivered?** When a customer buys in the shop, do they usually take it with them the same day, or have it delivered later? Our plan: a shop sale with a delivery charge goes into the normal delivery flow, and all other shop sales arrive already complete. Is that right?
7. **Card payments in the shop:** Which card terminal or provider does the shop use today? Do you want to move to Shopify's own card readers (these need Shopify Payments)?
8. **Shop stock:** Should the shop's stock be counted in Shopify, going down automatically when something is sold, or kept on our Stock pages?
9. **Shop staff:** Who sells in the shop, and does any of them also need to use our app, or only the till?
10. **Shop sales in Xero:** The old Xero report left out cash-at-store sales. Should shop card sales also be left out, or included?

## Scheduled jobs on the old system (new, 4 December)

The old site runs many jobs on a timer. We read the files (see `docs/cron-audit.md`) but the schedule lives on the old server, so we need your help to see which ones really run.

11. **Which jobs really run?** Please ask whoever looks after the old server for the list of scheduled jobs (the "crontab") with the times they run. We need it to know which of the jobs we read are live, and how often.

## Support tickets panel (new, 21 December)

The panel is built and working with tickets logged by hand. The two answers below decide how real customer email reaches it.

12. **How does each support address reach your team today?** For `customerservice@cfsonline.co.uk`, `deliveries@cfsonline.co.uk`, `hello@cfsonline.co.uk` and `accounts@cfsonline.co.uk`, please tell us for each one: (a) it is its own Gmail login, (b) it is forwarded into another inbox (which one), or (c) the mail is hosted somewhere else (cPanel, Microsoft, the web host, another provider). If you read it in a mail program or webmail, name it. You said you will get access to the mailboxes: please tell us when, and who will give it to us.
13. **Signature and common replies:** (a) the signature that goes at the end of your emails today (text or a screenshot), with each staff member's own name and email; (b) the 5 to 10 replies you send most often, so they can become ready-made reply templates.

### Later, when the live CFS Shopify store is built: customer returns page

Customers will be able to sign in, see their orders and ask for a return or refund; the request arrives in the app and staff handle the refund there as today. See `docs/customer-returns-feasibility.md`.

14. **Return rules:** how many days after delivery can a customer ask for a return, and which items cannot be returned (made to order, sale items, certain brands)? The reasons start as change of mind after delivery, manufacturing defect or damage or missing fittings, and wrong item.
