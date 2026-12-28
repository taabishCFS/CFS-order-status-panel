// What each brand (EmailSite) shows in emails, documents and the delivery confirm page, editable on the Settings page: the customer service,
// deliveries and accounts email address (customer service is also the reply-to), the phone number, the two sender names and the logo.
import { ensureSeeded } from "./seed/index.server";
import { LOGO } from "./seed/sites";
import { loadDefaultSite } from "./default-site.server";

export const BRAND_EMAIL_FIELDS = ["serviceEmail", "deliveriesEmail", "accountsEmail"];
export const BRAND_TEXT_FIELDS = ["phone", "fromName", "deliveriesFromName", "logoUrl"];
const SELECT = { isDefault: true, code: true, name: true, serviceEmail: true, deliveriesEmail: true, accountsEmail: true, phone: true, fromName: true, deliveriesFromName: true, logoUrl: true };
const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

/** [{ isDefault, code, name, serviceEmail, ... logoUrl }]: the default site first, then the others by name. */
export async function listBrandEmails(db, shop) {
  await ensureSeeded(db, shop);
  const rows = await db.emailSite.findMany({ where: { shop }, select: SELECT });
  const chosen = rows.some((r) => r.isDefault) ? null : await loadDefaultSite(db, shop);
  return rows.map((r) => ({ ...r, isDefault: Boolean(r.isDefault || (chosen && chosen.code === r.code)) })).sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name) || a.code.localeCompare(b.code));
}

const CODE = /^[A-Za-z0-9]{2,20}$/;

/** Reads a new site { code, name }. */
export function readNewBrand(body) {
  const code = typeof body?.code === "string" ? body.code.trim() : "";
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (!CODE.test(code)) return { error: "bad_request", message: "Give a short code of 2 to 20 letters or numbers, for example UD." };
  if (!name || name.length > 80) return { error: "bad_request", message: "Give the site's name (up to 80 characters)." };
  return { value: { code, name } };
}

/**
 * Adds a site. It starts as a copy of the default site's details (emails, phone, web address) with its own sender names, and the starting logo,
 * so nothing is empty; staff then change them. @returns {Promise<{ok:true}|{ok:false,error:string,message:string}>}
 */
export async function addBrand(db, shop, { code, name }) {
  await ensureSeeded(db, shop);
  const rows = await db.emailSite.findMany({ where: { shop }, select: { code: true } });
  if (rows.some((r) => r.code.toLowerCase() === code.toLowerCase())) return { ok: false, error: "exists", message: `There is already a site with the code ${code}.` };
  const base = await loadDefaultSite(db, shop);
  const from = base ?? { url: "https://", serviceEmail: "", deliveriesEmail: "", accountsEmail: "", phone: "" };
  try {
    await db.emailSite.create({ data: {
      shop, code, name, url: from.url, serviceEmail: from.serviceEmail, deliveriesEmail: from.deliveriesEmail, accountsEmail: from.accountsEmail, phone: from.phone,
      fromName: `Customer Service ${name}`, deliveriesFromName: `Deliveries ${name}`, logoUrl: LOGO, isDefault: !base,
    } });
  } catch (error) {
    if (error?.code === "P2002") return { ok: false, error: "exists", message: `There is already a site with the code ${code}.` };
    throw error;
  }
  return { ok: true };
}

/**
 * Removes a site. The default site cannot be removed (choose another default first). Orders that carry the site keep it and are sent as
 * the default site. @returns {Promise<{ok:true,orders:number}|{ok:false,error:string,message:string}>}
 */
export async function removeBrand(db, shop, code) {
  await ensureSeeded(db, shop);
  const row = await db.emailSite.findFirst({ where: { shop, code } });
  if (!row) return { ok: false, error: "not_found", message: "That site does not exist." };
  const def = await loadDefaultSite(db, shop);
  if (def && def.code === row.code) return { ok: false, error: "is_default", message: "This is the default site. Make another site the default first, then remove this one." };
  const orders = await db.order.count({ where: { shop, site: row.code } });
  await db.emailSite.deleteMany({ where: { shop, code: row.code } });
  return { ok: true, orders };
}

/** Makes a site the default (the only one). */
export async function setDefaultBrand(db, shop, code) {
  await ensureSeeded(db, shop);
  const row = await db.emailSite.findFirst({ where: { shop, code } });
  if (!row) return { ok: false, error: "not_found", message: "That site does not exist." };
  await db.emailSite.updateMany({ where: { shop }, data: { isDefault: false } });
  await db.emailSite.updateMany({ where: { shop, code: row.code }, data: { isDefault: true } });
  return { ok: true };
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
