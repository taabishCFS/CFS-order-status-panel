// The customer service, deliveries and accounts email address of each brand (EmailSite), editable on the Settings page.
// These are the addresses shown in emails, documents and the delivery confirm page, and the reply-to of emails.
import { ensureSeeded } from "./seed/index.server";
import { SITES } from "./seed/sites";

export const BRAND_EMAIL_FIELDS = ["serviceEmail", "deliveriesEmail", "accountsEmail"];
const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const ORDER = new Map(SITES.map((s, i) => [s.code, i]));

/** [{ code, name, serviceEmail, deliveriesEmail, accountsEmail }] in the usual brand order. */
export async function listBrandEmails(db, shop) {
  await ensureSeeded(db, shop);
  const rows = await db.emailSite.findMany({ where: { shop }, select: { code: true, name: true, serviceEmail: true, deliveriesEmail: true, accountsEmail: true } });
  return rows.sort((a, b) => (ORDER.get(a.code) ?? 99) - (ORDER.get(b.code) ?? 99));
}

/** Reads { code, field, address }. An address is required (these three cannot be empty). */
export function readBrandEmail(body) {
  const code = typeof body?.code === "string" ? body.code.trim() : "";
  const field = body?.field;
  const address = typeof body?.address === "string" ? body.address.trim() : "";
  if (!code || code.length > 20 || !BRAND_EMAIL_FIELDS.includes(field)) return { error: "bad_request", message: "Choose a brand and which address to change." };
  if (!address || address.length > 200 || !EMAIL.test(address)) return { error: "bad_request", message: "That does not look like an email address." };
  return { value: { code, field, address } };
}

/** @returns {Promise<{ok:true,address:string}|{ok:false,error:string,message:string}>} */
export async function setBrandEmail(db, shop, { code, field, address }) {
  await ensureSeeded(db, shop);
  const done = await db.emailSite.updateMany({ where: { shop, code }, data: { [field]: address } });
  return done.count === 1 ? { ok: true, address } : { ok: false, error: "not_found", message: "That brand does not exist." };
}
