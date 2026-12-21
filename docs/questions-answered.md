# Questions answered

The answered questions from the admin head, and what we did about each one. These used to be at the end of `docs/questions-for-admin-head.md`.

**Numbers:** the questions in this table keep the numbers they had when they were first asked (the open list is renumbered each time it is tidied, so its numbers will not match). Questions 16 to 23 are the support tickets questions and 28 to 32 the shop questions; the two Revolut and by-vendor questions were added on 8 December and have no earlier number.

## Answered (up to 8 December) and what we did

Please correct anything we got wrong.

| No. | Your answer | What we will do |
|---|---|---|
| 1 | Brands that order by **website** are not emailed; the others get the order form. The full list of 72 suppliers, each with its email and WEBSITE or ORDER FORM, is in `BRAND AND DETAILS.xlsx`. The brand name outside the brackets is the Shopify vendor name. | Brands marked WEBSITE are set as hand-ordered (no email); ORDER FORM brands are emailed. Staff typed addresses stay editable on the Suppliers page. **For now (8 Dec):** a Supplier test address on Settings sends every Process Order and Chase-up to the admin's own email, for every brand. When testing is done we load the sheet once and clear the test address. |
| 2 | Supplier emails come from the same sheet (the Email column). | Same as above: the sheet's addresses are loaded once at go-live. The sending address and who is copied are the existing email settings. |
| 9 | Scotland charge is recognised by the **postcode**. | Delivery Booking hides orders with a Scotland postcode unless the Scotland area is chosen, as the old list did. |
| 11 | Copy the old system. | Supplier Collection addresses are shown as the old page showed them (type them on the Suppliers page, copied from the old list). |
| 12 | Copy the old system exactly. | **Change:** Print Delivery Notes prints **one note per ticked line**, not one per order. |
| 13 | Only an admin can assign permissions; no other staff can change them. An admin can make another staff member an admin, who can then change permissions. | Already how the app works: only people holding "Manage permissions" can open the Permissions page and save changes, and they can tick that box for others. The app refuses to remove the last admin. The admin ticks each person's permissions in the app, so no list is needed from you. |
| 14 | Copy the old Pay To Supplier page exactly. | Add the regular, prepayment, collection and offer discounts, in the old order, using the old percentages. We will read the old page to get them exactly. |
| 15 | For now copy the old system. | Clearance is decided by the old clearance categories (about 33), not by the word "Clearance" in the name. We will read the old list. |
| 24 | Only **HUMZ** arrives in containers. | Container stock is HUMZ only. Every other brand uses free stock. |
| 25 | If an order or item is cancelled, put the quantity back in the container and de-allocate it. | Cancelling returns the quantity to the container and removes the allocation. Container order is soonest first. |
| 26 | Other brands: **Due In Stock**. HUMZ container stock: **Container Stock** status. | Statuses follow the old jobs (see the next row). |
| 27 | 65 is always the number. | Freight per item = (item CBM ÷ 65) × the container's freight. |
| 33 | Keep the wording exactly like the old system. | **Checked 7 Dec:** the old Review Eligible "email" was not a customer email. It was a Trustpilot invitation (subject "<site> Trustpilot Review Request : <order no>", with the customer and products inside, copied to each brand's Trustpilot invitation address), and Trustpilot wrote the customer's email. There is no old wording to copy. See question 3. |
| 34 | Copy the old system. | **Checked 7 Dec:** the three types match (Free Stock, Display Stock, Send Back To Supplier). The printed label now also matches the old layout (no address or product code; items, quantity, Instructions). |
| 35 | Do as the old system. | Email sending, templates and sign-off follow the old order page. |
| 36 | That is enough; also check what the old system does. | **Checked 7 Dec:** the old admin has no proforma file upload (only per-item supplier invoice no., date and amount typed by hand). Ours attaches a file and changes no status, so keep it as it is. |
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
| 49 (was open question 25 until 8 Dec) | For now do it like the old system. | **Container alert:** the old job emailed five addresses. **8 Dec change:** no address is built into the app; the admin types the alert addresses on the Settings page. **Balance reminder copy:** the old job (`cronInstockBalance.php`) copies the brand's customer service address (customerservice@cfsonline.co.uk, @thefurnshop.co.uk or @furntastic.co.uk) and one admin address. The admin copy address is typed on the Settings page (none built in). |
| 10 | Copy the old one. | The areas are the old ones. Staff type them on the Area page, or we fill the Area page from the old list (areas and postcode beginnings) when you ask. |
| 16 | There is one mailbox, customerservice@cfsonline.co.uk, and also hello@cfsonline.co.uk. Mostly these two, so work with them for now. | The support tickets panel reads those two addresses. |
| 17 | One person can be in more than one department. For now create **Delivery**, **Refund** and **Cancellation**. | Three departments to start; a staff member can belong to several. |
| 18 | By the **words in the subject**, or the app suggests the department by reading the email. | The panel suggests the department from the subject and the email text; staff can correct it by hand. |
| 19 | New tickets go to whoever has the **fewest open tickets**, and a follow-up goes back to the same person. | Owner rule: fewest open tickets; a customer's follow-up stays with the same owner. |
| 20 | Go with our suggestion. | Statuses: New, Open, Pending, Resolved, Closed. A customer reply to a Pending or Resolved ticket reopens it. |
| 21 | Staff can reply from inside the app. If staff reply from Gmail, that trail must be tracked too. | Replies from the app go out from the same Gmail address in the same thread. Replies sent from Gmail are picked up in the thread and shown on the ticket. |
| 22 | Not tickets: supplier emails, carrier emails, newsletters, marketing and our own order emails. | Those are filtered out. |
| 23 | Yes: the website forms are still used, and their requests come into the same panel. | The panel also takes the website form requests (cancel order, change address, confirm delivery and others). |
| New, 8 Dec: Revolut Orders | Yes, Revolut is still used; use the old page. | **Built 8 Dec:** the Revolut Orders card on the Dashboard (the Paypal Orders report for Revolut orders). |
| New, 8 Dec: Service Issue by vendor | Yes, for now copy the old system exactly; once the team has tested we will remove or add things. | **Built 8 Dec:** the Service Issue Report By Vendor card on the Dashboard. We will change it after the team's testing. |
| 3 (Trustpilot addresses) | The CFS address was given yesterday. For testing use the admin's own email. **Each brand needs its own** address, so add a setting for the Trustpilot invitation address. | Trustpilot invitations go to a per-brand address; until a brand has its own, the server setting (TRUSTPILOT_INVITE_EMAIL, set to the admin's email while testing) is used. Needs a setting for each brand (see the build below). |
| 47 (Klaviyo, Trustpilot, Revolut) | (a) Klaviyo is needed; if Shopify sends it to Klaviyo that is enough. (b) Yes, the app sends the Trustpilot invitation. (c) Skip the Revolut shipping and tracking. | (a) Our app sends nothing to Klaviyo; Shopify does. (b) As built. (c) **Not built, and dropped from the list:** no Revolut shipping or tracking send. |
| Support panel, 21 Dec: old emails | Yes, bring old emails in when the mailbox is connected. | Importing recent mail is wanted. Only mail that is still unresolved becomes tickets (see the old Help Desk answer below). |
| Support panel, 21 Dec: replying | Reply from the app, and the mail trail must also be in the mailbox. | Replies go out from the support address in the same conversation, so they also show in the mailbox's Sent and thread. The signature comes later (open question 17). |
| Support panel, 21 Dec: permissions | Go with our plan. | All support staff work tickets (`support_reply`); only the main admins change the settings (`support_manage`). |
| Support panel, 21 Dec: retention | Keep closed tickets for now. | No deletion of closed tickets. |
| Support panel, 21 Dec: website forms | Ignore the current website forms; the forms must work through the new Shopify store site. | The form entry (`docs/support-intake.md`) stays for the new store's forms; nothing is wired to the old website. |
| Support panel, 21 Dec: old Help Desk | No, old tickets are not brought across; only the unresolved ones. | Only unresolved tickets (and unanswered mail) are brought in when the mailbox is connected. |
| Returns page, 21 Dec: photos | Yes, customers can upload photos. | The returns page lets the customer attach photos. |
| Returns page, 21 Dec: refunds | Refunds are handled from the app by our staff, as now. | The request arrives in the Refund Orders List; staff decide and mark it refunded as today. No automatic refund. |
| Support panel, 21 Dec: volume | About 150 to 200 emails a day, possibly more. | The mailbox is checked every few minutes and the ticket list is paged. |
| Support panel, 21 Dec: departments | Any staff member can work any department. | New tickets go to whoever has the fewest New, Open or Pending tickets among all staff. |
| Support panel, 21 Dec: four addresses | There are four addresses (deliveries@, hello@, customerservice@, accounts@) and every query, including Returns, Damages and service issues, Accounts and Trade, can arrive at any of them. Sort by subject and body. | Fourth mailbox `accounts@` added. Query types: Delivery, Refund, Returns, Damages and service issues, Accounts, Trade (plus Cancellation and Sales). A mailbox no longer decides the type. |
| Support panel, 21 Dec: never a ticket | Anything outside those types (supplier stock sheets, pricing lists, offers, delivery bookings) is never a ticket. | Mail from supplier addresses and domains saved on the Suppliers page is skipped. Other mail that matches no type waits in a Review tab for a person (kept for the first weeks). |
| Support panel, 21 Dec: signature | Each reply carries the replying staff member's name and email. Exact signature and common replies come once there is mailbox access. | Open question 13. |
| Support panel, 21 Dec: 24 hours | Flag tickets unanswered for 24 hours on the staff member; email the admin which staff have unanswered tickets; admins also get a tab of flagged tickets. | Flagged tab (managers only) and one daily email to the admin addresses listing each staff member and their overdue tickets. |
| Support panel, 21 Dec: return reasons | Change of mind after delivery, manufacturing defect, damage or missing fittings, wrong item (more later). | Recorded for the customer returns page. |
| Support panel, 21 Dec: all tickets tab | A tab with every ticket, filters for brand, staff and status, tick to assign, and whether it was assigned automatically. | Built (v209). |
| Support panel, 21 Dec: ticket page | Like the old help desk: details on the left, the trail on the right. Tickets also at the end of the order page, with the conversation. | Built (v209); replying from there comes with the mailbox. |
| Support panel, 21 Dec: supplier ticket | A button on the ticket and on the order page opens a pop-up with a template and the brand's supplier address; the supplier's reply is tracked as a linked ticket. | Not built yet (B14). |
| Support panel, 21 Dec: replacement order | A button creates the replacement order (RCFS + the original number) with the lines ticked, as on the old page; the original's ticket trail goes with it. | Not built yet (B15). The old page copies the customer, address, payment option and instructions, sets status Replacement, greys the original line, writes a Service Issue Report row and emails the supplier. |
| Support panel, 21 Dec: matching | Lookup uses the order number, else the customer's email together with the postcode; never the postcode alone. | Built (v209). |
| Support panel, 22 Dec: how the addresses reach the team | The four addresses are four separate Google Workspace Gmail accounts on cfsonline.co.uk (customerservice@, deliveries@, hello@, accounts@); mail for each is read in its own Gmail, and replies go out through the web host's SMTP as that address. | Connected one by one with the Gmail API (internal Workspace app, no expiry); setup in `docs/gmail-setup.md`. |
