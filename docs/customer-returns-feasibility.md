# Customer returns and refunds page on the live CFS store: feasibility (18 December 2026)

**Wanted:** on the live CFS Shopify store, a page where a customer signs in, sees their orders, raises a return or refund for an order, and the request arrives in this app.

**Verdict: feasible.** Shopify supports it directly; nothing here needs a workaround. Needs the live CFS store on **new customer accounts** (the Shopify sign-in with a one-time code).

## Ways to build it

| | Way | What the customer sees | Effort |
|---|---|---|---|
| A (recommended) | **Customer account extension** in this app: a "Return or refund" button on each order (order action menu) and a full page tied to the order (`customer-account.order.page.render`). Reads the order's items, sends the request to our server with Shopify's signed customer token. | Inside their normal account, their own orders, pick items and a reason, photos if wanted | about 4 to 6 days |
| B | Shopify's own **Returns** in customer accounts (native request-a-return) plus a webhook (`returns/request`) into our app | Shopify's standard return screen; less control over wording, refund reasons and photos | about 1 to 2 days |
| C | A storefront page through our **app proxy** (already used for delivery confirmation) | A page on the shop's own site; needs classic or new sign-in; more custom code, less polished | about 3 to 4 days |

## How a request reaches the app (A)
1. The extension calls our server with the customer session token; the server verifies it and reads that customer's orders through Shopify, so a customer can only ever see and act on their own orders.
2. The request becomes: a **Refund Orders List** row (existing refund request, status requested, reason and items) and a **support ticket** in a Returns department with the order linked and photos attached, so the team sees it in one place. Staff still decide and mark it refunded: money is never moved automatically.
3. The customer gets a confirmation email through the existing email module, and status updates later.

## Open points to decide when we start
- Which return reasons and which items are eligible (days since delivery, brands that cannot be returned).
- Whether customers can attach photos (damaged goods) and how many.
- Whether to also create a Shopify return record (for Shopify's own reports) or keep returns only in this app.
- Both CFS and sister stores later: the extension is installed per store.

## Prerequisites
- The live CFS store set up and the app installed with customer-account scopes (`customer_read_orders`; protected customer data approval for names and emails).
- Needs `shopify app deploy` (an extension is a new app component).
