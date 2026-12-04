# Questions still open

Updated 4 December 2026 (fifth update: more answers filed under "Answered" at the end). Answered by: ____________________ Date: ____________

Open questions are listed first. Answered questions have moved to the end, with what we will do about each one.

## Suppliers

1. **Process Order, brands that order by hand:** Which brands should NOT get an order email because staff order from them by hand or on the supplier's website (for example Actona)? For the others we will email the order form.
2. **Supplier details:** Which email address should each supplier's order form go to, should anyone be copied, and which address should it be sent from? (Staff can type the supplier emails into the app; we only need to know the sending address and who is copied.)

## Reviews

3. **Trustpilot review link and invitations:** The Review Eligible box on the order page now emails the customer a review request, but the link in it is only our website address for now. Please send the Trustpilot review link (or one per brand if each brand has its own page). The old system also copied every request to a Trustpilot invitation address for each brand, so Trustpilot sent its own invitation. Do you still want that? If yes, please send each brand's Trustpilot invitation address (the old ones were for CFS, TFS and FURN) and the "from" address to use for each.

## Left for later (from the first list)

4. **Xero account codes:** Please list every Xero account code used and what decides which one an order gets (brand, product type or payment method). Is the tax type "20% (VAT on Income)" still right?

## Delivery weights, volumes and tracking

5. **Where weight, volume, tracking number and boxes are entered:** In the old system these were typed on each order line (number of boxes, volume in CBM, packaging weight) and the TNT tracking number was added later. Who enters them, and when: when the product is set up, when the order is placed, or when it is booked with the carrier? Is the weight and volume the same every time for a product code, or different for each order? Please send a sample of where they are kept today (a spreadsheet is fine). The new app holds none of these yet, so we need this to add the fields.
6. **20Kg TNT Orders:** The old page lists items for the 20Kg TNT service. Which items belong on it (a weight limit, or certain brands or couriers)? Is this page still used? We cannot build it until the weights above exist.
7. **FurDeco booking file, empty columns:** The new FurDeco file leaves Parts, Cube, Weight (KG), Delivery Instructions and Other Instructions empty. Does FurDeco reject rows without them, or are they filled in by hand after downloading? Which of them must be filled in for FurDeco to accept the file?
8. **Greyed rows for other staff:** In the old order lists some rows were greyed out for certain staff. What did the grey mean (an order someone else is working on, a locked order, a status)? Who should see it greyed?

## Delivery booking and printing

10. **The 12 delivery areas and their postcodes:** The Area page is built but empty. Please send the list of areas (the old ones were New Castle, Area2 to Area9-10, Scotland, Ireland & Northern Ireland, Remote Postcode) with the postcode beginnings for each, for example NE, DH, SR.

## New questions (30 November)

13. **Who gets which permission:** Each staff member now has a tick-list instead of a shared password. Please tick, for each person, which of these they may do:

    | Permission | Staff who should have it |
    |---|---|
    | Change delivery and service charges | |
    | Work the refund list | |
    | Print delivery notes | |
    | Process Order and chase suppliers | |
    | Book and reschedule deliveries | |
    | Pay suppliers | |
    | Edit drivers, vans and slots (and areas) | |
    | See the Marketing Sales Report | |
    | Edit free stock, SBTS and containers | |
    | Work the credit notes | |
    | Add and delete damage photos | |
    | Download the Clearance CSV (shows cost) | |
    | Resend invoices | |
    | Change brand terms | |
    | Edit email templates | |
    | Edit order items, address and email customers | |
    | Manage permissions (admins only) | |

    Everyone can still open and read every list; only these actions are restricted. **Already decided:** only an admin (someone with "Manage permissions") can change what staff may do; an admin can make another person an admin, and that person can then change permissions too. What is still needed from you is the tick-list above for each person.


## Support tickets panel (new feature)

The idea: every customer email to our Gmail becomes a ticket in the app, is given a department and a staff member, and staff work their tickets from one panel (New, Open, Pending and so on). Everyone can see everyone's tickets; if one person answers another person's ticket, it stays in the owner's list. We already know the mail arrives in a normal Gmail account (not Google Workspace).

16. **Which email addresses:** Do customers write to one shared Gmail address that everyone checks, or to several addresses (for example one per department)? Please list every address the panel should read.
17. **Departments and staff:** Please list the departments (for example Delivery, Refund, Cancellation, ...) and which staff work in each. Can one person be in more than one department?
18. **How a ticket gets its department:** Today, how do you decide which department an email belongs to: by the address it was sent to, by words in the subject, or by someone reading it? Would you like the app to suggest the department by reading the email (it can be corrected by hand)?
19. **How a ticket gets its staff member:** Inside a department, should new tickets be shared out in turn (as the old Help Desk did), go to whoever has the fewest open tickets, or wait for someone to pick them up? Should a customer's follow-up email always go back to the same person?
20. **Statuses:** Which statuses do you want? Our suggestion: New (nobody has opened it), Open (being worked on), Pending (waiting for the customer to answer), Resolved, Closed. A customer reply to a Pending or Resolved ticket would reopen it.
21. **Replying:** Should staff reply from inside the app (the reply goes from the same Gmail address and stays in the same email thread, so it also shows in Gmail), or keep replying in Gmail and only use the app to track? Do you want ready-made reply templates?
22. **What is not a ticket:** Which emails should NOT become tickets (supplier emails, carrier emails, newsletters, marketing, our own order emails)? Roughly how many customer emails arrive a day, and should older emails already in the inbox be brought in when we start?
23. **The old Help Desk and website forms:** The old system's Help Desk took requests from forms on the website (cancel order, change address, confirm delivery and others). Are those forms still used, and should those requests come into the same panel?

## The shop and Point of Sale (new, 3 December)

Point of Sale is Shopify's till for selling in person. The shop sells almost everything. These questions decide how shop sales and shop staff fit in.

28. **Taken away or delivered?** When a customer buys in the shop, do they usually take it with them the same day, or have it delivered later? Our plan: a shop sale with a delivery charge goes into the normal delivery flow, and all other shop sales arrive already complete. Is that right?
29. **Card payments in the shop:** Which card terminal or provider does the shop use today? Do you want to move to Shopify's own card readers (these need Shopify Payments)?
30. **Shop stock:** Should the shop's stock be counted in Shopify, going down automatically when something is sold, or kept on our Stock pages?
31. **Shop staff:** Who sells in the shop, and does any of them also need to use our app, or only the till?
32. **Shop sales in Xero:** The old Xero report left out cash-at-store sales. Should shop card sales also be left out, or included?

## Scheduled jobs on the old system (new, 4 December)

The old site runs many jobs on a timer. We read the files (see `docs/cron-audit.md`) but the schedule lives on the old server, so we need your help to see which ones really run.

43. **Which jobs really run?** Please ask whoever looks after the old server for the list of scheduled jobs (the "crontab") with the times they run. We need it to know which of the jobs we read are live, and how often. 
47. **Klaviyo, Trustpilot and Revolut (please confirm each).** You answered "yes". We read that as yes to all three, but please confirm: (a) Klaviyo gets orders straight from Shopify, so our app sends nothing to Klaviyo; (b) our app sends the Trustpilot invitation after an order is Completed (see question 3 for the addresses); (c) our app sends shipping and tracking to Revolut for Revolut orders (it never went live in the old system, so is it wanted now?). - 
49. **Who gets the balance reminder copy and the container alerts?** You said the balance reminder copy goes to "the admin", and the container alert stays an email as well as a list on the Containers page. Please give the exact email address for the admin copy, and the addresses for the container alert (the old job sent it to five people: please confirm who should still get it).

## Answered (4 December) and what we will do

Please correct anything we got wrong.

| No. | Your answer | What we will do |
|---|---|---|
| 9 | Scotland charge is recognised by the **postcode**. | Delivery Booking hides orders with a Scotland postcode unless the Scotland area is chosen, as the old list did. |
| 11 | Copy the old system. | Supplier Collection addresses are shown as the old page showed them (type them on the Suppliers page, copied from the old list). |
| 12 | Copy the old system exactly. | **Change:** Print Delivery Notes prints **one note per ticked line**, not one per order. |
| 13 (rule) | Only an admin can assign permissions; no other staff can change them. An admin can make another staff member an admin, who can then change permissions. | Already how the app works: only people holding "Manage permissions" can open the Permissions page and save changes, and they can tick that box for others. The app refuses to remove the last admin. The per-person tick-list in question 13 is still open. |
| 14 | Copy the old Pay To Supplier page exactly. | Add the regular, prepayment, collection and offer discounts, in the old order, using the old percentages. We will read the old page to get them exactly. |
| 15 | For now copy the old system. | Clearance is decided by the old clearance categories (about 33), not by the word "Clearance" in the name. We will read the old list. |
| 24 | Only **HUMZ** arrives in containers. | Container stock is HUMZ only. Every other brand uses free stock. |
| 25 | If an order or item is cancelled, put the quantity back in the container and de-allocate it. | Cancelling returns the quantity to the container and removes the allocation. Container order is soonest first. |
| 26 | Other brands: **Due In Stock**. HUMZ container stock: **Container Stock** status. | Statuses follow the old jobs (see the next row). |
| 27 | 65 is always the number. | Freight per item = (item CBM ÷ 65) × the container's freight. |
| 33 | Keep the wording exactly like the old system. | Replace the new review email text with the old wording. |
| 34 | Copy the old system. | Return label types to match the old page exactly (we will check the old list and fix ours if different). |
| 35 | Do as the old system. | Email sending, templates and sign-off follow the old order page. |
| 36 | That is enough; also check what the old system does. | Keep as it is; we will read the old proforma upload to see whether it changed status. |
| 37 | Staff assign by hand when the automatic job has an issue. | The buttons stay, as in the old system. |
| 38 | The jobs run every **20 to 30 minutes**. | The new automatic allocation runs on a timer about every 20 to 30 minutes. |
| 39 | Only HUMZ has container stock. | Container job is HUMZ only. |
| 40 | No new status or new thing; do as the old system. | Manual assigning leaves the status alone. **The extra status "Allocated From Container Stock" (63) is not used.** |
| 41 | Copy the old system. | Same hiding rules as the old buttons. |
| 42 | Depends on the brand: HUMZ always container; copy the old system. | HUMZ items use container stock, all other items use free stock (replaces our "free stock first" rule). |
| 46 | FurDeco auto-marking will **not** run. TNT will: a product that was marked TNT is marked TNT again when ordered again. | No FurDeco automation. A TNT rule is added (see question 48). |
| 44 | The balance reminder sends **by itself** and staff also get a **manual button** to send it. The admin gets the copy. | Build the reminder for Instock orders (Sage Pay / PayPal Express with a balance, every open line Instock), automatic and with a button on the order page. Copy goes to the admin address (question 49). |
| 45 | Yes: keep the container alert and **also show the list on the Containers page**. | Daily email of containers due in 2 and in 7 days, plus a "due soon" list on the Containers page. Recipients to confirm (question 49). |
| 48 | Same **product code**; only lines whose product was marked TNT before; staff can change it by hand. | When a new order line has a product code that was marked TNT before, it is marked TNT automatically. Staff can change the van on the line as usual. |
| Automatic jobs (the three notes under question 37-42, now removed) | Keep exactly as the old system only. | Build the free stock job (all statuses and rules in the old file) and the HUMZ container job, with the same status results. |
