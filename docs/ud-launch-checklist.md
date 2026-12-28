# Urban Deco trial: launch checklist

Written 17 December 2026, updated 18 December 2026 (guide v194). The Urban Deco trial runs side by side with the old CFS app. Staff keep working in the old app; the new Shopify app is proven on Urban Deco with live trials. Owner: **You** = the user, **Me** = Claude. Status: Done, Open, Later (before the real go-live), Parked.

## Decisions taken

| # | Decision | Answer |
|---|---|---|
| A1 | Who owns the Shopify organisation of the live store | The user does, so installing the app is easy |
| A2 | Which lists show every store's orders | The whole app, every page, like the old app |
| A3 | The real Urban Deco store address | `urbandecouk.myshopify.com` and `b3ab82-4.myshopify.com` are two addresses of the **same** store (Settings > Domains, primary domain www.urbandeco.co.uk). The app already holds the store as **`b3ab82-4.myshopify.com`** (153 orders). Use that address; never add the other one as a second store |
| A4 | Stock during the trial | The app holds Urban Deco's own stock; staff adjust CFS by hand in the old app |
| A5 | Success measures | The scenario scorecard: every scenario works, same result as the old app, time and clicks no worse, no wrong data |
| - | Read-only | Stays a Render setting only (`READ_ONLY_SHOPS`). Live store stays read-only for the whole trial |
| - | Trial stores | `urban-deco-dev` is the hub with writes on. The live store is a sister store, read-only |
| - | Order state of sister stores | Kept in our database like the old backend (option B). Only real Shopify changes go to the order's own store |

## B. Shopify setup

| # | Item | Owner | Status |
|---|---|---|---|
| B1 | App installed on the live store (shop `b3ab82-4.myshopify.com`) | You | Done: Stores shows **Installed**, 247 orders |
| B2 | Accept the scopes (`read_orders`, `read_all_orders`, `write_orders`, `write_order_edits`) | You | Done with B1 |
| B3 | Check the webhooks arrive, then one backfill | Me | Done: backfill run on 17 Dec (stopped at 85, enough for the trial); live orders show in every list |
| B4 | Live store stays on `READ_ONLY_SHOPS` | You | Done (both addresses listed) |
| B5 | `read_users` for verified staff names (needs Plus or Advanced) | You | Later: names show "unverified" until then |

## C. Render and Supabase

| # | Item | Owner | Status |
|---|---|---|---|
| C1 | Pending migrations applied (`store_setup`, `stores`, `store_linked`) | You | Done |
| C2 | `?connect_timeout=15` kept on `DIRECT_URL` | You | Done |
| C3 | Render plan that does not sleep | You | Later: before the real go-live |
| C4 | Supabase backups | You | Later: before the real go-live (trial data only for now) |
| C5 | Alerts for failed webhooks or a quiet store | Me and you | Open for you: Render email alerts on failed deploys and a free uptime monitor on `/healthz`. The "no order for 48 hours" warning on the Stores page is built |

## D. Email

| # | Item | Owner | Status |
|---|---|---|---|
| D1 | Email stays in test mode with a test address | You | Done |
| D2 | Complete the Urban Deco site details | Me and you | Open for you: Settings > Site details > Urbandeco. Upload its logo (kept in Shopify Files) and confirm the phone against the old app. The edit boxes and logo upload are built |
| D3 | Send a test of each email to ourselves | You | Open |
| D4 | Trustpilot address for Urban Deco | You | Later: before the real go-live |
| D5 | CFS logo in the reply signature: upload it on Settings > Site details > CFS (kept in Shopify Files of the dev store) | You | Open: do now, it shows in every reply sent from the app |
| D6 | Reply signature pictures: social media icons and award badges as public links, then add them to `SIGNATURE_IMAGES` in `app/support/reply.server.js` | You (links), then me | Later: before the real go-live (question 15) |
| D7 | Customer returns and refunds page on the live CFS store (D1b in `docs/remaining-work.md`) | Me, after the live CFS store exists | Later: before the real go-live. Needs the return rules (question 14) |

## E. Store setup in the app

| # | Item | Owner | Status |
|---|---|---|---|
| E1 | Stores: names, sites, mark `urban-deco-dev` as the hub | You | Done (names and sites). Press Make this the hub on urban-deco-dev if the live store still shows Hub: it now carries the setup across |
| E2 | Refresh brands; brand terms, discounts, supplier contacts for Urban Deco's brands | You | Open |
| E3 | Permissions per staff member | You | Open |
| E4 | Dollar rate | You | Open |
| E5 | Load Urban Deco's free stock and containers with the existing imports | You | Open |

## F. Still to build (Me), one step at a time

| # | Item | Status |
|---|---|---|
| F1 | Another store's order opens from any linked store (read-only page, read through the server). A new store sets itself up on install | Done (guide v180), to try after the redeploy |
| F2 | A sister store's order state kept in our database, working boxes work on other stores' orders | Built (guide v181), to try after migration + redeploy |
| F3 | Every page of the app lists every linked store's orders | Done (guide v183-185, v189 refund row buttons). Every row button acts on the store the ticked rows belong to |
| F4 | Site logo images in the lists | Done (guide v194): the lists show a site's uploaded logo, else its text mark |
| F5 | Write-enabled trial on `urban-deco-dev`; remove blocks that apply only to read-only | Done (guide v184): the dev store is the hub with changes allowed; the browser block is lifted on pages that go through the app |
| F6 | Edit boxes for each site's phone, sender names and logo (D2) | Done (guide v184): Settings > Brand details |
| F7 | "Quiet store" warning on the Stores page (C5) | Done (guide v184). Also set a free uptime monitor on `/healthz` and Render email alerts (You) |
| F8 | All setup shared from the hub, so every page looks the same on every store | Done (guide v186-188) |
| F9 | Add a site from the Stores page; any site can be a store's Site | Done (guide v187) |
| F10 | Staff upload each site's logo in Settings (kept in Shopify Files) | Done (guide v193) |
| F11 | Make this the hub carries the saved setup across | Done (guide v194) |
| F12 | Tidier layouts: Suppliers, Brand Terms, Stores, Settings | Done (guide v190-192) |

## G. Checking before the team starts

| # | Item | Owner | Status |
|---|---|---|---|
| G1 | Scenario scorecard on `urban-deco-dev`: book delivery, reschedule, change product, expected-date email, allocate stock, refund | You and me | Drafted: `docs/scenario-scorecard.md` (20 scenarios), you try them |
| G2 | Live store's order counts and totals against Shopify after the backfill | Me | Met for the trial (50 or more orders is enough); a full count check can be done on request |
| G3 | Real-data checks: bulk proforma upload, delivery notes printing, CSV downloads, Free Stock and SBTS pages against the old ones | You and me | Open |
| G4 | The app as a non-admin staff member | You | Open |
| G5 | Final `npm audit` and a plan for the Prisma 7 upgrade | Me | Done: `docs/audit-2026-12-17.md` (no finding reaches the running app from outside) |

## H. Running the trial

| # | Item | Owner | Status |
|---|---|---|---|
| H1 | The team's written daily task list, to check for gaps | You | Open |
| H2 | One-page team guide (the staff guide is at v194) | Me | Done: `docs/team-guide.md` |
| H3 | A channel for problems and one fix cycle a week | You | Open |

## I. After the trial

1. Take the live store off read-only, only after the scorecard passes.
2. Rollback: put the store back on `READ_ONLY_SHOPS` and keep working in the old app.
3. Install on CFS when it moves to Shopify and make it the hub.
4. Do the "Later" items: Render plan, Supabase backups, Trustpilot address, `read_users`.

## Adding any new store (what Urban Deco proves)

1. Install the app on the new store (custom install link). The first sign-in makes its Stores row, linked to the hub by default.
2. The app reads the store's brands and copies its newest 1,000 orders by itself. Older orders come through the Backfill action.
3. On the Stores page: set its name and Site (add the site first with Add a site if it is a new brand).
4. For a live store the team must not change in Shopify, add it to the Render setting READ_ONLY_SHOPS.
5. Staff see its orders on every store's lists. Suppliers, terms, templates, settings, staff, areas, fleet and stock are the hub's, so nothing is set up again.
6. Check: order count against the store, one order opens, one status change saves, one email previews.

## Still to do, in order

1. **You:** deploy is live. Press Make this the hub on urban-deco-dev, upload the Urban Deco logo, check the lists show it (D2).
2. **You:** send a test of each email to yourselves (D3).
3. **You:** setup data for Urban Deco's brands: supplier emails, brand terms, permissions, dollar rate, free stock and containers (E2 to E5).
4. **You:** run the 20 scenarios in `docs/scenario-scorecard.md` and send me every failure with its row number (G1).
5. **You:** real-data checks and a non-admin check (G3, G4).
6. **You:** uptime monitor on `/healthz`, Render alerts, the team's daily task list, a problem channel (C5, H1, H3).
7. **Me:** fix what the scorecard turns up. Nothing else is waiting on me.
8. **After the trial:** take the live store off read-only (I), then the Prisma 7 upgrade (`docs/audit-2026-12-17.md`).
9. **Before the real go-live:** Render plan that does not sleep, Supabase backups, Trustpilot address, `read_users`, email out of test mode (C3, C4, D4, B5).
10. **For CFS later (not built):** moving CFS's order history from the old PHP app.
