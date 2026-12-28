// The company details printed on invoices, delivery notes and the supplier order form: legal name, registered address, company number, VAT number.
// Staff edit them on Settings > Company details; COMPANY in documents.js is only what a shop starts with before anyone has saved its own.
import { COMPANY } from "./documents.js";

const clip = (v, n) => String(v ?? "").slice(0, n);
const FIELDS = [["legalName", 120], ["address", 300], ["companyNo", 40], ["vatNo", 40]];

/** The saved company details with the starting values filling any gap. */
export function readCompany(value) {
  const v = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  return Object.fromEntries(FIELDS.map(([k, n]) => [k, typeof v[k] === "string" && v[k].trim() ? clip(v[k], n).trim() : COMPANY[k]]));
}

export const loadCompany = async (db, shop) => readCompany(typeof db.shopSetting?.findFirst === "function" ? (await db.shopSetting.findFirst({ where: { shop }, select: { companyDetails: true } }))?.companyDetails : null);

/** Reads what staff typed: every field needs some text. Returns { value } or { error, message }. */
export function readCompanyBody(body) {
  const out = {};
  for (const [k, n] of FIELDS) {
    const text = clip(body?.[k], n).trim();
    if (!text) return { error: "bad_request", message: "Fill in the legal name, address, company number and VAT number." };
    out[k] = text;
  }
  return { value: out };
}

export async function saveCompany(db, shop, value, actor) {
  const who = { updatedById: actor?.id ?? null, updatedByName: actor?.name ?? null };
  await db.shopSetting.upsert({ where: { shop }, create: { shop, companyDetails: value, ...who }, update: { companyDetails: value, ...who } });
  return { ok: true };
}
