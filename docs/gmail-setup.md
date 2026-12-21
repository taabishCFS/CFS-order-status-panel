# Connecting the four support mailboxes (Gmail)

The four addresses (customerservice@, deliveries@, hello@, accounts@) are Google Workspace accounts on cfsonline.co.uk ("Managed by cfsonline.co.uk"). The app reads each one through the Gmail API after a one-time sign-in. Nothing here stores a password: only an encrypted long-lasting token per mailbox.

What the app does once connected:
- Every few minutes (GitHub timer `.github/workflows/support-mail.yml`, or **Check mail now** on Support settings) it reads each connected mailbox for mail that arrived **after** the connection. Old mail is not imported.
- A customer's mail becomes a ticket (sorted, order-matched and assigned as built before). Mail from suppliers, newsletters, automatic replies and our own addresses is not a ticket.
- When someone answers a customer **from Gmail**, that reply is read back into the ticket (it shows in the conversation and the ticket becomes Pending). A mail we send first never opens a ticket.
- A supplier's reply whose subject contains "[Supplier ticket #n]" joins that supplier ticket. Other supplier mail that names one of our order numbers also becomes a supplier ticket; stock sheets and price lists are skipped.
- Replying from the app is the next step (the permission `gmail.send` is already asked for, so you will not have to approve again).

## One-time setup (about 15 minutes, a Workspace admin does it: hello@cfsonline.co.uk showed "Admin console")

1. Open https://console.cloud.google.com signed in as the admin. Choose the organisation **cfsonline.co.uk** at the top, then **New project**, name it `CFS Support Mail`, Create.
2. **APIs & Services > Library**, search **Gmail API**, press **Enable**.
3. **APIs & Services > OAuth consent screen** (newer screens call it Google Auth Platform): choose user type **Internal**, app name `CFS Support`, support email = your address, developer email = your address, Save. Under **Data access / Scopes** add: `.../auth/gmail.readonly`, `.../auth/gmail.send`, `openid`, `email`. Internal means no Google review and the sign-in never expires.
4. **APIs & Services > Credentials > Create credentials > OAuth client ID**: application type **Web application**, name `CFS Support`. Under **Authorized redirect URIs** add exactly:
   `https://cfs-order-status-panel.onrender.com/api/gmail/callback`
   Create. Google shows a **Client ID** and a **Client secret**.
5. In **Render > the app > Environment** add these (do not paste the secret anywhere else, and not in chat):
   - `GOOGLE_CLIENT_ID` = the Client ID
   - `GOOGLE_CLIENT_SECRET` = the Client secret
   - `MAIL_TOKEN_KEY` = 64 hex characters that encrypt the saved tokens. Make one with: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` and keep a copy somewhere safe (if it is lost, mailboxes must be connected again).
   - `SHOPIFY_APP_URL` and `SHOPIFY_API_SECRET` already exist on Render; check they are there.
   Save, and let Render redeploy (the redeploy also applies migration `20261245090000_support_gmail`).
6. In the app: **Support settings > Mailboxes**, for each of the four mailboxes press **Connect Gmail**. A new tab opens; sign in as **that mailbox's own account** (the app refuses a different account), press Allow. The tab says "Connected". The mailbox line then shows "Gmail connected".
7. Make sure the repository has the secret `CRON_SECRET` and variable `APP_URL` (the other timers use them) and that `AUTO_ALLOCATE_SHOPS` on Render lists the hub shop. Commit and push `.github/workflows/support-mail.yml` to `main`.
8. Try it: send a test email to one of the addresses from a personal address, press **Check mail now**, and open Support tickets.

## If something does not work
- "Gmail is not set up on the server yet": one of the five Render values in step 5 is missing, or `MAIL_TOKEN_KEY` is not exactly 64 hex characters.
- "You signed in as X, but this mailbox is Y": use that mailbox's own Google account in the new tab.
- A mailbox says "Gmail sign-in no longer works: reconnect": the password was changed, the token was removed in the Google account, or the admin revoked the app. Press **Reconnect Gmail**.
- Google says "access blocked / app not verified": the consent screen was not set to **Internal** (step 3), or the person signing in is not on cfsonline.co.uk.
- Nothing appears: the timer runs only for shops in `AUTO_ALLOCATE_SHOPS`; use **Check mail now** to read straight away.
