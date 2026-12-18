// Credit or pro-forma terms per brand (how the brand's supplier is paid). Read by the payment reports.
import { listBrands } from "./list-query.server.js";
import { containerBrandSet } from "./stock-brand.js";
import { hundredthsToText, percentToHundredths } from "./supplier-discount.js";

export const TERMS = ["credit", "proforma"];
const MAX_BRAND = 200;

/**
 * [{ brand, terms: "credit" | "proforma" | null, regular, prepayment, collection }] for every brand that has orders or a saved setting, A to Z.
 * The three discounts are percentages as text ("5.5"), empty when there is none.
 */
export async function listBrandTerms(db, shop) {
  const [brands, saved, discounts, stockRows] = await Promise.all([listBrands(db, shop), db.brandTerms.findMany({ where: { shop } }), db.brandDiscount.findMany({ where: { shop } }), db.brandStock ? db.brandStock.findMany({ where: { shop } }) : []]);
  const containerBrands = containerBrandSet(stockRows);
  const byBrand = new Map(saved.map((s) => [s.brand, s.terms]));
  const discOf = new Map(discounts.map((d) => [d.brand, d]));
  const names = [...new Set([...brands, ...byBrand.keys(), ...discOf.keys(), ...stockRows.map((r) => r.brand)])].sort((a, b) => a.localeCompare(b));
  return names.map((brand) => {
    const d = discOf.get(brand);
    return { brand, terms: byBrand.get(brand) ?? null, regular: hundredthsToText(d?.regularHundredths ?? 0), prepayment: hundredthsToText(d?.prepaymentHundredths ?? 0), collection: hundredthsToText(d?.collectionHundredths ?? 0), stock: containerBrands.has(brand.trim().toLowerCase()) ? "container" : "free" };
  });
}

/** Where a brand's stock comes from: "container" or "free". source null goes back to the default (Humz and Urban Deco: container). */
export async function saveBrandStock(db, shop, { brand, source }, staff) {
  const name = typeof brand === "string" ? brand.trim() : "";
  if (!name || name.length > MAX_BRAND) return { ok: false, error: "bad_request" };
  if (source !== null && source !== "container" && source !== "free") return { ok: false, error: "bad_request" };
  if (source === null) {
    await db.brandStock.deleteMany({ where: { shop, brand: name } });
    return { ok: true };
  }
  const data = { source, updatedByName: staff?.name ?? null };
  await db.brandStock.upsert({ where: { shop_brand: { shop, brand: name } }, create: { shop, brand: name, ...data }, update: data });
  return { ok: true };
}

/** Set a brand's three supplier discounts (percent text, empty = none). Returns { ok: true } or { ok: false, error }. */
export async function saveBrandDiscounts(db, shop, { brand, regular, prepayment, collection }, staff) {
  const name = typeof brand === "string" ? brand.trim() : "";
  if (!name || name.length > MAX_BRAND) return { ok: false, error: "bad_request" };
  const h = [regular, prepayment, collection].map(percentToHundredths);
  if (h.includes(undefined)) return { ok: false, error: "bad_percent" };
  const [regularHundredths, prepaymentHundredths, collectionHundredths] = h;
  if (h.every((x) => x === 0)) {
    await db.brandDiscount.deleteMany({ where: { shop, brand: name } });
    return { ok: true };
  }
  const data = { regularHundredths, prepaymentHundredths, collectionHundredths, updatedByName: staff?.name ?? null };
  await db.brandDiscount.upsert({ where: { shop_brand: { shop, brand: name } }, create: { shop, brand: name, ...data }, update: data });
  return { ok: true };
}

/** Set a brand's terms; terms null clears it. Returns { ok: true } or { ok: false, error }. */
export async function saveBrandTerms(db, shop, { brand, terms }, staff) {
  const name = typeof brand === "string" ? brand.trim() : "";
  if (!name || name.length > MAX_BRAND) return { ok: false, error: "bad_request" };
  if (terms !== null && !TERMS.includes(terms)) return { ok: false, error: "bad_request" };
  if (terms === null) {
    await db.brandTerms.deleteMany({ where: { shop, brand: name } });
    return { ok: true };
  }
  const data = { terms, updatedById: staff?.id ?? null, updatedByName: staff?.name ?? null };
  await db.brandTerms.upsert({ where: { shop_brand: { shop, brand: name } }, create: { shop, brand: name, ...data }, update: data });
  return { ok: true };
}

export const MAX_IMPORT_ROWS = 5000;
const CHUNK = 400;
const MAX_REPORTED = 50;

/** What one spreadsheet cell means: "credit", "proforma", "clear" (remove the setting), "skip" (blank: leave the brand alone) or null (not understood). */
export function normaliseTerms(text) {
  const t = String(text ?? "").toLowerCase().replace(/[^a-z]/g, "");
  if (t === "") return "skip";
  if (t === "credit") return "credit";
  if (t === "proforma") return "proforma";
  if (t === "clear" || t === "none" || t === "notset") return "clear";
  return null;
}

const DISCOUNT_FIELDS = [["regular", "regularHundredths", "Regular %"], ["prepayment", "prepaymentHundredths", "Pre-payment %"], ["collection", "collectionHundredths", "Collection %"]];

/**
 * Apply a spreadsheet of { line, brand, terms, regular, prepayment, collection } rows. Blank terms leave a brand alone; "Clear" removes its
 * setting. A blank discount cell leaves that discount as it is; 0 removes it; otherwise it is a percentage from 0 to 50.
 * Returns { ok: true, saved, cleared, unchanged, discountsSaved, rejected: [{ line, reason }] (first 50), rejectedCount } or { ok: false, error }.
 * If a brand appears twice, the last row wins. Rows that are not understood are rejected and the rest still go in.
 */
export async function importBrandTerms(db, shop, rows, staff) {
  if (!Array.isArray(rows) || rows.length < 1) return { ok: false, error: "bad_request" };
  if (rows.length > MAX_IMPORT_ROWS) return { ok: false, error: "too_many_rows" };

  const rejected = [];
  const wanted = new Map(); // brand -> "credit" | "proforma" | "clear"
  const discountWanted = new Map(); // brand -> { regularHundredths?, prepaymentHundredths?, collectionHundredths? }
  let unchanged = 0;
  for (const row of rows) {
    const line = Number.isInteger(row?.line) ? row.line : null;
    const brand = typeof row?.brand === "string" ? row.brand.trim() : "";
    if (!brand) { rejected.push({ line, reason: "The brand name is empty." }); continue; }
    if (brand.length > MAX_BRAND) { rejected.push({ line, reason: `The brand name "${brand.slice(0, 30)}..." is too long.` }); continue; }
    const terms = normaliseTerms(row.terms);
    if (terms === null) { rejected.push({ line, reason: `"${String(row.terms).slice(0, 30)}" for ${brand} is not Credit, Pro-forma or Clear.` }); continue; }
    const changes = {};
    let bad = null;
    for (const [key, column, name] of DISCOUNT_FIELDS) {
      const text = String(row[key] ?? "").trim();
      if (text === "") continue;
      const h = percentToHundredths(text);
      if (h === undefined) { bad = `"${text.slice(0, 20)}" for ${brand} is not a ${name} from 0 to 50.`; break; }
      changes[column] = h;
    }
    if (bad) { rejected.push({ line, reason: bad }); continue; }
    const hasDiscount = Object.keys(changes).length > 0;
    if (terms === "skip" && !hasDiscount) { unchanged += 1; continue; }
    if (terms !== "skip") wanted.set(brand, terms);
    if (hasDiscount) discountWanted.set(brand, { ...(discountWanted.get(brand) ?? {}), ...changes });
  }

  const who = { updatedById: staff?.id ?? null, updatedByName: staff?.name ?? null };
  const ops = [...wanted].map(([brand, terms]) =>
    terms === "clear"
      ? db.brandTerms.deleteMany({ where: { shop, brand } })
      : db.brandTerms.upsert({ where: { shop_brand: { shop, brand } }, create: { shop, brand, terms, ...who }, update: { terms, ...who } }),
  );
  for (let i = 0; i < ops.length; i += CHUNK) await db.$transaction(ops.slice(i, i + CHUNK));

  // Discounts: a column left blank keeps what the brand has now, so read the current values first.
  const brandsToChange = [...discountWanted.keys()];
  const current = new Map();
  for (let i = 0; i < brandsToChange.length; i += CHUNK) {
    for (const d of await db.brandDiscount.findMany({ where: { shop, brand: { in: brandsToChange.slice(i, i + CHUNK) } } })) current.set(d.brand, d);
  }
  const discountOps = brandsToChange.map((brand) => {
    const old = current.get(brand);
    const data = { regularHundredths: old?.regularHundredths ?? 0, prepaymentHundredths: old?.prepaymentHundredths ?? 0, collectionHundredths: old?.collectionHundredths ?? 0, ...discountWanted.get(brand) };
    return DISCOUNT_FIELDS.every(([, column]) => data[column] === 0)
      ? db.brandDiscount.deleteMany({ where: { shop, brand } })
      : db.brandDiscount.upsert({ where: { shop_brand: { shop, brand } }, create: { shop, brand, ...data, updatedByName: staff?.name ?? null }, update: { ...data, updatedByName: staff?.name ?? null } });
  });
  for (let i = 0; i < discountOps.length; i += CHUNK) await db.$transaction(discountOps.slice(i, i + CHUNK));

  const cleared = [...wanted.values()].filter((t) => t === "clear").length;
  return { ok: true, saved: wanted.size - cleared, cleared, unchanged, discountsSaved: brandsToChange.length, rejected: rejected.slice(0, MAX_REPORTED), rejectedCount: rejected.length };
}
