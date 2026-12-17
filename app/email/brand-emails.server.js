// What each brand (EmailSite) shows in emails, documents and the delivery confirm page, editable on the Settings page: the customer service,
// deliveries and accounts email address (customer service is also the reply-to), the phone number, the two sender names and the logo.
import { ensureSeeded } from "./seed/index.server";
import { SITES } from "./seed/sites";

export const BRAND_EMAIL_FIELDS = ["serviceEmail", "deliveriesEmail", "accountsEmail"];
export const BRAND_TEXT_FIELDS = ["phone", "fromName", "deliveriesFromName", "logoUrl"];
const SELECT = { code: true, name: true, serviceEmail: true, deliveriesEmail: true, accountsEmail: true, phone: true, fromName: true, deliveriesFromName: true, logoUrl: true };
const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const ORDER = new Map(SITES.map((s, i) => [s.code, i]));

/** [{ code, name, serviceEmail, deliveriesEmail, accountsEmail, phone, fromName, deliveriesFromName, logoUrl }] in the usual brand order. */
export async function listBrandEmails(db, shop) {
  await ensureSeeded(db, shop);
  const rows = await db.emailSite.findMany({ where: { shop }, select: SELECT });
  return rows.sort((a, b) => (ORDER.get(a.code) ?? 99) - (ORDER.get(b.code) ?? 99));
}

const TEXT_RULES = {
  phone: { max: 40, message: "Give a phone number of up to 40 characters.", ok: (v) => /^[0-9 +()\-.]+$/.test(v) },
  fromName: { max: 80, message: "Give a sender name of up to 80 characters.", ok: (v) => !/[<>"\r\n]/.test(v) },
  deliveriesFromName: { max: 80, message: "Give a sender name of up to 80 characters.", ok: (v) => !/[<>"\r\n]/.test(v) },
  logoUrl: { max: 500, message: "The logo must be a web address starting with https://.", ok: (v) => /^https:\/\/[^\s"'<>]+$/.test(v) },
};

/** Reads { code, field, address }. The three email addresses, the phone, the two sender names and the logo address cannot be empty. */
export function readBrandEmail(body) {
  const code = typeof body?.code === "string" ? body.code.trim() : "";
  const field = body?.field;
  const address = typeof body?.address === "string" ? body.address.trim() : "";
  const isMail = BRAND_EMAIL_FIELDS.includes(field);
  if (!code || code.length > 20 || !(isMail || BRAND_TEXT_FIELDS.includes(field))) return { error: "bad_request", message: "Choose a brand and which detail to change." };
  if (isMail) {
    if (!address || address.length > 200 || !EMAIL.test(address)) return { error: "bad_request", message: "That does not look like an email address." };
  } else {
    const rule = TEXT_RULES[field];
    if (!address || address.length > rule.max || !rule.ok(address)) return { error: "bad_request", message: rule.message };
  }
  return { value: { code, field, address } };
}

/** @returns {Promise<{ok:true,address:string}|{ok:false,error:string,message:string}>} */
export async function setBrandEmail(db, shop, { code, field, address }) {
  await ensureSeeded(db, shop);
  const done = await db.emailSite.updateMany({ where: { shop, code }, data: { [field]: address } });
  return done.count === 1 ? { ok: true, address } : { ok: false, error: "not_found", message: "That brand does not exist." };
}
