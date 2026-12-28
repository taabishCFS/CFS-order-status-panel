// The default site: the one an order with no site (or an unknown one) is sent as, and the one used for replies, the delivery pages and the
// supplier emails. Staff choose it on Settings > Site details ("Make this the default"). Nothing here names a site: a shop that has not
// chosen yet uses the site called CFS (what every shop started with), else the first site it has.
import { DEFAULT_SITE_CODE } from "./seed/sites.js";

/** The default EmailSite row for a shop, or null when the shop has no sites. */
export async function loadDefaultSite(db, shop) {
  const table = db.emailSite;
  const chosen = typeof table.findFirst === "function" ? await table.findFirst({ where: { shop, isDefault: true } }) : null;
  if (chosen) return chosen;
  const legacy = typeof table.findUnique === "function" ? await table.findUnique({ where: { shop_code: { shop, code: DEFAULT_SITE_CODE } } }) : null;
  if (legacy) return legacy;
  return typeof table.findFirst === "function" ? table.findFirst({ where: { shop }, orderBy: { code: "asc" } }) : null;
}

/** The site row for an order's own site code, or null when the order has none (the caller then uses the default). */
export async function loadOrderSite(db, shop, code) {
  if (!code) return null;
  const exact = await db.emailSite.findUnique({ where: { shop_code: { shop, code } } });
  if (exact || typeof db.emailSite.findFirst !== "function") return exact;
  return db.emailSite.findFirst({ where: { shop, code: { equals: code, mode: "insensitive" } } });
}
