# Sending the app's emails through the connected mailboxes

Built 28 Dec 2026 (guide v247). The order status emails, delivery emails, balance reminders, invoices, supplier emails and the internal alerts can now go out through the same Google sign-in that reads the support tickets. Resend is no longer needed (its code stays as a fallback: `MAIL_PROVIDER=resend`).

## Render variables
| Variable | Value |
|---|---|
| `MAIL_PROVIDER` | `gmail` |
| `MAIL_MODE` | `log` first, then `test`, then `live` (`live` only when `APP_ENV=production`) |
| `MAIL_TEST_ALLOWLIST` | your own address(es), comma separated, for `test` mode |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `MAIL_TOKEN_KEY` | already set for the Support tickets panel |
| `EMAIL_MAX_PER_HOUR` | optional cap (default 50); raise it for go-live |

`MAIL_FROM_ADDRESS` and `RESEND_API_KEY` are not used in this mode.

## Which mailbox sends
1. The mailbox whose address is the email's reply-to address: delivery emails reply to the site's deliveries address, accounts emails to its accounts address, everything else to its customer service address (Settings > Site details).
2. Otherwise the mailbox whose address is in the From line.
3. Otherwise the customer service mailbox (the first connected one in the support queue).

Gmail always shows the mailbox's own address as the sender. The sender name is the site's (for example "Delivery Team"). When the reply-to address is another address (a site whose own mailbox is not connected), customers who reply go to that address.

So connect one mailbox per address the sites use (Support settings > Mailboxes > Connect). A site whose addresses are not connected sends from the customer service mailbox with its own reply-to.

## Limits and failures
- Google Workspace allows about 2,000 sends a day per mailbox (500 on a free Gmail account). Each email counts against the mailbox that sent it.
- A mailbox that is disconnected or refused by Google makes the email fail with the reason in the Email log; the failed row can be retried once the mailbox is connected again. A 429 or 5xx from Gmail is retried automatically (three tries).
- Attachments (invoice PDFs) are fetched from their link and attached; 18 MB in all at most.
- The sent copy appears in the mailbox's Sent folder.
