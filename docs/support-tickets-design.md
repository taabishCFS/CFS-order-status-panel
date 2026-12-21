# Support tickets panel: design (questions answered 8 December: ready to build when the user says so)

Status: **panel built 18 December 2026 (guide v203): tickets, departments, owners, notes, order matching, settings, logging by hand. Not built yet: connecting a mailbox (Gmail API or IMAP) and replying from the app.** Original status: design only. Written 4 December 2026 from what is known today. Start only when the user says so. Open decisions are marked **[Q10-17]** (the numbers in `docs/questions-for-admin-head.md`) or **[my call]** (a default I chose; change it freely).

## Decisions from the admin head (8 December 2026)

Answers are in `docs/questions-answered.md` (original numbers 16 to 23). They replace the **[Q..]** open points below.

- **Mailboxes:** customerservice@cfsonline.co.uk and hello@cfsonline.co.uk.
- **Departments:** Delivery, Refund, Cancellation to start. One person may be in several departments.
- **Department rule:** from the words in the subject, and the app also suggests one by reading the email; staff can correct it.
- **Owner rule:** a new ticket goes to the person with the **fewest open tickets** (New, Open or Pending) among the department's people, or all staff if the department has nobody ticked; a customer's follow-up goes back to the same person; staff can reassign by hand (18 December).
- **No auto-close (18 December):** Resolved tickets stay Resolved until staff close them.
- **Statuses:** New, Open, Pending, Resolved, Closed; a customer reply to Pending or Resolved reopens it.
- **Replying:** staff can reply inside the app; a reply sent from Gmail is tracked on the ticket too.
- **Not tickets:** supplier emails, carrier emails, newsletters, marketing and our own order emails.
- **Website forms:** still used; their requests come into the same panel.
- Old mail (21 December): yes, bring it in when the mailbox is connected, but only unresolved mail becomes tickets. Replies are sent from the app and the trail stays in the mailbox. Closed tickets are kept. Website forms: the old ones are ignored; forms come from the new Shopify store site.
- Still open: how many emails arrive a day.
- **Mailboxes (18 December):** customerservice@ (support, sorted by keywords), deliveries@ (all Delivery), hello@ (sales enquiries, own queue). How each address reaches us (own Gmail login, forwarded into one Gmail, or hosted elsewhere) is still to be found out; the panel was built first and `ingestMessage` in `app/support/tickets.server.js` is the one entry point a connector will call.

## 1. Why and what

Customers write to a normal Gmail account (not Google Workspace). Emails get missed because nobody owns them. We want every customer email to become a **ticket** with a department, a staff owner and a status, shown in one panel inside the app, linked to the customer's order.

Success looks like: no customer email sits unseen; each ticket has one owner; staff can see everyone's tickets; answering someone else's ticket keeps it in the owner's list (covers absences); a ticket shows next to the order it is about.

**Not goals:** a general helpdesk product, live chat (the old "AI Support" is the website chat and stays separate), phone logging, selling this to others (that is the hub plan).
**Anti-goals:** a ticket system that is slower than Gmail for the person answering; duplicate tickets; sending a reply to the wrong customer; losing the email thread in Gmail.

## 2. What exists today (to reuse)

- **Staff identity and permissions:** verified Shopify staff sign-in (`StaffMember`, `staffFromSession`), per-person permission keys (`app/staff/permissions.server.js`), `refusal(db, shop, staff, key)` on server routes.
- **Order mirror:** `Order` has `name`, `customerName`, `email`, so a ticket can be matched to orders by email address or order number.
- **Email module:** `EmailOutbox`, `EmailTemplate` (+ versions), layout, `renderContent`/`wrapInLayout`, modes log/test/live with an allow-list, sent from `orders.cfsonline.co.uk` through Resend. Ticket replies could reuse templates, but replies must come from the support Gmail address (see 4.3), not Resend.
- **Files in Shopify Files:** the staged-upload pattern used for notes, proforma and damage photos (for attachments).
- **UI kit:** Polaris web components, `LegacyButton`, list pages with paging, filters and ↗ new-tab links.
- **Old prior art:** the legacy Help Desk (`help_desk_tickets`, table `order_mail`) took website-form requests only: queues CS / CHUP / CSP / Archive, round-robin over 7 agents, no mailbox reading.

## 3. Approaches considered

| | Approach | Trade-off |
|---|---|---|
| A | **Gmail API** (OAuth). Read, label and send as the support address. | Threads, labels and replies stay in Gmail, so Gmail and the panel agree. A normal (non-Workspace) account means an unverified Google app with a one-time consent screen, limited to test users (the support Gmail account itself is enough). Refresh token must be stored securely. |
| B | IMAP read + SMTP send with a Gmail app password. | Easiest start (needs 2-step verification). Threading and "mark as read" are clumsy; Google can disable app passwords; no push. |
| C | Buy a helpdesk (Gorgias, Zendesk, Freshdesk). | Working in days, monthly cost per agent. Lives outside the app, so no ticket on the order page unless integrated. |
| D | Forward Gmail to an inbound-email service (Resend/Postmark inbound) and keep tickets only in the app. | No Gmail credentials, but Gmail would no longer hold the conversation; staff replies would not show in Gmail. |

**Recommendation: A (Gmail API).** It keeps Gmail as the source of truth, replies show in the same thread, and tickets link to orders. B is the fallback if the Google consent screen is a problem. C is the right choice if the team wants this working this month and accepts a separate tool. **[Q15]** (reply from the app or only track) can still change this: if staff keep replying in Gmail, a read-only version of A is much simpler.

## 4. Design (approach A)

### 4.1 Reading mail
- One OAuth connection per support address, done once on a **Support settings** page by a main admin (Connect Gmail button). Scopes: `gmail.readonly` + `gmail.modify` (labels) + `gmail.send` only if replying from the app. Refresh token stored encrypted (same approach as `encrypted-session-storage.server.js`).
- **Polling, not push [my call]:** the Render free plan sleeps and Gmail push needs a public Pub/Sub topic. Poll every 2 to 5 minutes with Gmail's `history.list` from the last `historyId` (fall back to a date query if the id expired). A Render cron job or an external pinger calls a protected `/api/support/poll` route. A "Check now" button for staff.
- Only mail that matches the filters becomes a ticket **[Q16]**: inbox only, not from our own addresses or order emails, not newsletters (`List-Unsubscribe`, `Precedence: bulk`), not no-reply senders, optional sender block list and subject rules. Default start date = the day it is switched on (older mail is imported only if the answer to Q16 says so).

### 4.2 Tickets and threads
- A Gmail **thread** = one ticket. New message in a known thread adds to that ticket; if the ticket was Resolved or Pending it **reopens** **[Q14]**.
- A customer follow-up always returns to the **same owner** **[Q13, my call: yes]**.
- **Order match:** by order number in the subject or body (`#1038`, `CFS337891`, `UD3238`), else by sender email against `Order.email`. Several matches are listed; staff can link or unlink orders by hand. A ticket with no match is still a ticket.
- **Department** **[Q11, Q12]:** first by destination address if several are read, then by simple keyword rules the admin head can edit (delivery, refund, cancellation...), then "Unsorted" for someone to pick. Optional later: a suggested department from an AI classifier, always correctable, never silent **[Q12]**.
- **Owner** **[Q13]:** new tickets are shared out in turn inside the department (default), or go to whoever has the fewest open tickets, or wait unclaimed. A "Take it" and "Reassign" action; the ticket stays with its owner if another person answers.
- **Statuses [Q14, my default]:** New (nobody opened it), Open, Pending (waiting for the customer), Resolved, Closed (auto after N days Resolved). Tabs show counts. A ticket becomes Open when its owner first opens it.
- **Never lose mail:** every fetched message id is stored; re-polls are idempotent (unique on Gmail message id). If a poll fails the panel shows "last checked N minutes ago" in red.

### 4.3 Replying **[Q15]**
- Staff write the reply in the panel (the same rich-text composer used for order emails, plus ticket templates). The app sends it **through Gmail** as the support address, in the same thread (`threadId`, `In-Reply-To`, `References`), so it also appears in Gmail's Sent. Signature with the staff member's first name.
- Internal notes on a ticket (not visible to the customer), with files, reusing the `OrderNote` pattern.
- Attachments from customers: shown as links; downloaded on demand through the Gmail API, not stored, unless staff attach one to an order (then stored in Shopify Files).
- Safeguards: reply goes only to the ticket's customer address (editable with a warning); sending is blocked in test mode unless the recipient is on the allow-list (same rule as the email module).

### 4.4 Panel (staff UI, `app/ui`)
- **Tickets page** (menu item, like Orders): tabs New / Open / Pending / Resolved / Closed / All, plus "Mine" and "Unassigned". Filters: department, owner, order number, search (subject, sender, text). Table: subject, customer, order links (↗), department, owner, status, age, last message, a red badge when waiting longer than a target time **[my call: 24h]**.
- **Ticket page:** the conversation (newest at the bottom), customer details, linked orders with status, department / owner / status controls, reply box, internal notes, history of changes (who, when).
- **Order page:** a "Tickets" box listing tickets linked to the order, with a button to open them; ticket changes also appear in the order's Activity log.
- **Support settings:** connect/disconnect Gmail, filters, departments (name, keywords, staff members, routing method), statuses' auto-close days, reply templates, signature.
- Button style, spinners and permissions follow the rest of the app (`LegacyButton`, one spinner per button).

### 4.5 Permissions
New keys (names are my call): `support_view` (everyone can read, as other lists), `support_reply` (send replies, change status), `support_manage` (departments, routing, Gmail connection, reassign others' tickets). Main admins hold `support_manage`.

### 4.6 Data model (Prisma, all rows carry `shop`)
- `SupportMailbox` (address, encrypted refresh token, last historyId, last polled at, status).
- `SupportDepartment` (name, keywords, routing method, active) and `SupportDepartmentStaff` (department, staffId).
- `SupportTicket` (shop, gmailThreadId unique per mailbox, subject, customerEmail, customerName, departmentId, ownerStaffId, status, firstMessageAt, lastMessageAt, lastCustomerMessageAt, lastStaffReplyAt, resolvedAt, createdAt).
- `SupportMessage` (ticketId, gmailMessageId unique, direction in/out, from, to, cc, subject, bodyText, bodyHtml (sanitised with `app/email/sanitize.js`), receivedAt, sentByStaffId, attachments JSON).
- `SupportTicketOrder` (ticketId, orderId, matchedBy auto/manual).
- `SupportEvent` (ticketId, at, actor, kind: created, assigned, status, reply, note, reopened, linked, with JSON detail), also feeding the order Activity log.
- `SupportNote` (+ files, like `OrderNote`).
- `SupportTemplate` (name, body, department optional).
- One migration; tests with the same in-memory fake database style used for stock and notes.

### 4.7 Security and privacy
- Customer mail is personal data: tickets only visible to signed-in verified staff; no ticket data in URLs; logs never contain message bodies or tokens.
- Refresh token encrypted at rest; Gmail connection can be revoked from the settings page and from Google's account page.
- HTML from emails is sanitised (existing allow-list cleaner) and images from outside are not loaded automatically.
- The poll route is protected by a shared secret and never exposes data.
- Retention: a setting to delete closed ticket bodies after N months **[ask the admin head]**.

## 5. Phases (each ships alone)

1. **Read-only inbox (about 2 to 3 days):** Gmail connection, polling, tickets and messages, tabs, ticket page, order matching, order-page box. Staff still reply in Gmail. This alone fixes "emails get missed" if combined with owner assignment.
2. **Ownership and routing:** departments, keyword rules, round-robin or least-open, take / reassign, auto-reopen, unanswered badges.
3. **Reply from the app:** composer, templates, send as the support address in-thread, internal notes, signature.
4. **Polish:** Support settings page, auto-close, order Activity log entries, reports (tickets per department, first-response time), optional AI department suggestion.

## 6. Risks

- **Google consent screen for a normal account:** unverified app warning and a 7-day refresh-token expiry **while the app is in "Testing" status**. Fix: publish the app as "In production" (still unverified for fewer than 100 users) so the token does not expire weekly; confirm this when building. If it blocks us, fall back to IMAP (approach B).
- **Render free plan sleeps:** polling needs a cron job or a paid plan (already on the going-live list).
- **Wrong department or owner:** keep it correctable in one click, show who changed it.
- **Duplicates and loops:** unique Gmail message id; never create a ticket from our own sent mail or from the app's order emails.
- **Reply to the wrong person:** replies go only to the ticket's customer address, with a visible "To:" line.

## 7. To settle before building

The answers to **Q10-17** (addresses, departments and staff, department rule, owner rule, statuses, replying from the app, what is not a ticket, old website forms), plus: target response time for the red badge, retention for closed tickets, who may reply and who may reassign (permission list), and whether the old Help Desk website forms should create tickets too **[Q17]**.

## 8. Not included

Phone and chat logging, a customer-facing ticket portal, SLA reports beyond first response, social media messages, selling the system to other businesses (see `docs/cfs-hub-plan.md`).
