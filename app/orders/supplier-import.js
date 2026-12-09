// Importing the supplier list from a spreadsheet (saved as CSV): brand, supplier email, copy address, how the brand is ordered, collection address.
import { cleanEmails } from "./supplier-chase-rules.js";

export const MAX_SUPPLIER_ROWS = 2000;
const MAX_BRAND = 200;

/** The brand name outside any brackets: "Actona Group (Moda)" is the Shopify vendor "Actona Group". */
export function brandName(text) {
  return String(text ?? "").replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim();
}

/** WEBSITE (or phone, hand) means ordered by hand; ORDER FORM (or email) means emailed; anything else is unknown (null). */
export function orderedByHand(text) {
  const t = String(text ?? "").trim().toLowerCase().replace(/[\s_-]+/g, " ");
  if (!t || ["none", "n a", "na", "tbc"].includes(t)) return undefined; // blank or none: leave as it is
  if (["website", "web site", "phone", "hand", "manual", "by hand", "ordered by hand"].includes(t)) return true;
  if (["order form", "orderform", "email", "e mail", "form"].includes(t)) return false;
  return null;
}

/**
 * Checks the rows of an import against the brands already known (so "alexander rose" lands on the existing "Alexander Rose").
 * Each row: { line, brand, email?, cc?, process?, address? }. A column that is left blank keeps what the brand has now.
 * Returns { changes: [{ brand, email?, cc?, handOrdered?, address? }], rejected: [{ line, reason }], unchanged }.
 */
export function readSupplierRows(rows, knownBrands = []) {
  const known = new Map(knownBrands.map((b) => [b.trim().toLowerCase(), b]));
  const rejected = [];
  const byBrand = new Map();
  let unchanged = 0;
  for (const row of rows) {
    const line = Number.isInteger(row?.line) ? row.line : null;
    const name = brandName(row?.brand);
    if (!name) { rejected.push({ line, reason: "The brand name is empty." }); continue; }
    if (name.length > MAX_BRAND) { rejected.push({ line, reason: `The brand name "${name.slice(0, 30)}..." is too long.` }); continue; }
    const brand = known.get(name.toLowerCase()) ?? name;
    const change = {};
    let bad = null;
    if (row.email !== undefined && String(row.email).trim() !== "") {
      const email = cleanEmails(row.email, 3);
      if (email === null) bad = `The supplier email for ${brand} is not valid.`;
      else change.email = email;
    }
    if (!bad && row.cc !== undefined && String(row.cc).trim() !== "") {
      const cc = cleanEmails(row.cc, 5);
      if (cc === null) bad = `The copy address for ${brand} is not valid.`;
      else change.cc = cc;
    }
    if (!bad && row.process !== undefined) {
      const hand = orderedByHand(row.process);
      if (hand === null) bad = `"${String(row.process).slice(0, 30)}" for ${brand} is not WEBSITE or ORDER FORM.`;
      else if (hand !== undefined) change.handOrdered = hand;
    }
    if (!bad && row.address !== undefined && String(row.address).trim() !== "") change.address = String(row.address).trim().slice(0, 500);
    if (bad) { rejected.push({ line, reason: bad }); continue; }
    if (Object.keys(change).length === 0) { unchanged += 1; continue; }
    byBrand.set(brand, { ...(byBrand.get(brand) ?? {}), ...change, brand });
  }
  return { changes: [...byBrand.values()], rejected, unchanged };
}
