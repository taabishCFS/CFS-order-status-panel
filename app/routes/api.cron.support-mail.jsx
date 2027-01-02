import db from "../db.server";
import { refuseUnlessCron } from "../orders/cron-auth.server.js";
import { autoShops } from "../orders/auto-shops.js";
import { readMailConfig } from "../email/config.server";
import { autoApplyStock } from "../stock/stock-auto.server";
import { runSupplierEmails } from "../stock/supplier-emails.server";
import { pollStockMail } from "../stock/stock-imap.server";
import { unauthenticated } from "../shopify.server";
import { gmailConfig, pollShop } from "../support/gmail.server";

// Reads the connected support mailboxes (Gmail) and turns new mail into tickets. A timer calls this every few minutes with
//   Authorization: Bearer <CRON_SECRET>
// It runs for the shops named in AUTO_ALLOCATE_SHOPS. The same call reads the stock mailboxes (Stock mail page) when that switch is on.
async function handle(request) {
  const refused = refuseUnlessCron(request);
  if (refused) return refused;
  const cfg = gmailConfig();
  const shops = autoShops();
  if (shops.length === 0) return Response.json({ ok: true, note: "AUTO_ALLOCATE_SHOPS is empty: nothing to do" });
  const results = [];
  for (const shop of shops) {
    const entry = { shop };
    // The Gmail support mailboxes (needs the Google sign-in set up); supplier stock lists among them are kept for the Stock mail page.
    if (cfg.ok) {
      try { entry.mailboxes = await pollShop(db, cfg, shop); } catch (e) {
        console.error(`Support mail for ${shop} failed`, e?.message ?? e);
        entry.error = e instanceof Error ? e.message : String(e);
      }
    } else entry.note = "Gmail is not configured";
    // The stock mailboxes read by app password (IMAP). Does nothing while stock mail is switched off.
    try { entry.stockMail = await pollStockMail(db, shop); } catch (e) {
      console.error(`Stock mail for ${shop} failed`, e?.message ?? e);
      entry.stockMailError = e instanceof Error ? e.message : String(e);
    }
    // Lists from confirmed suppliers are applied when the automatic switch on the Stock mail page is on.
    try { entry.stockAuto = await autoApplyStock(db, shop, { getAdmin: async (s) => (await unauthenticated.admin(s)).admin }); } catch (e) {
      console.error(`Automatic stock update for ${shop} failed`, e?.message ?? e);
      entry.stockAutoError = e instanceof Error ? e.message : String(e);
    }
    // Supplier reminders (and the unanswered flag) when the Supplier emails switch is on; each reminder is sent once per due date.
    try { entry.supplierEmails = await runSupplierEmails(db, shop, { config: readMailConfig(process.env) }); } catch (e) {
      console.error(`Supplier emails for ${shop} failed`, e?.message ?? e);
      entry.supplierEmailsError = e instanceof Error ? e.message : String(e);
    }
    results.push(entry);
  }
  return Response.json({ ok: true, results });
}

export const loader = ({ request }) => handle(request);
export const action = ({ request }) => handle(request);
