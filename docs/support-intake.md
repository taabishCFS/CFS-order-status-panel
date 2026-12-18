# Website form entry for support tickets

Any website form can create a support ticket by posting to the app. Added 18 December 2026 (guide v205).

**Address:** `POST https://<the app's Render address>/api/support-intake`
**Header:** `x-support-token: <the secret>` (the Render setting `SUPPORT_INTAKE_TOKEN`; set it to a long random string). Without the setting the address answers 503; with a wrong token it answers 401.
**Call it from the website's own server, never from a visitor's browser**, or the secret would be visible to everyone.

JSON body:

| Field | Needed | What it is |
|---|---|---|
| `email` | yes | the customer's address |
| `message` | yes | what they wrote |
| `name`, `subject`, `phone`, `orderNumber` | no | shown in the ticket; an order number is matched to the order |
| `mailbox` | no | one of our addresses; default `customerservice@cfsonline.co.uk` (use `hello@cfsonline.co.uk` for sales enquiries) |
| `submissionId` | no | the form's own id; posting the same id twice gives one ticket |

Example:

```
curl -X POST https://<app>/api/support-intake -H "content-type: application/json" -H "x-support-token: <secret>" \
  -d '{"email":"sam@example.com","name":"Sam","subject":"Return","message":"I want to return my table","orderNumber":"UD3304","mailbox":"customerservice@cfsonline.co.uk"}'
```

Answer: `{"ok":true,"created":true,"duplicate":false,"skipped":null}`. A sender or subject on the "never a ticket" list answers `"skipped":"blocked_by_rule"` and makes no ticket.
