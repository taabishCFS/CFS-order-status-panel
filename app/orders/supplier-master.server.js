// The supplier master list (Suppliers > Supplier master): every supplier brand with how its stock comes, and when its price and data were last updated.
import { MAX_MONTHS, MAX_ROWS, dueInfo, looseName, readMasterInput, readSheetRows } from "./supplier-master-rules.js";

const todayOf = (now) => now.toISOString().slice(0, 10);
const FIELDS = ["name", "vendor", "deliveryTime", "website", "comments", "stockSource", "stockFrequency", "active", "priceDate", "priceNote", "dataDate", "dataNote"];

/** How many months after a date a supplier is asked for a new price or data. */
export async function loadReminderMonths(db, shop) {
  const row = typeof db.shopSetting?.findFirst === "function" ? await db.shopSetting.findFirst({ where: { shop }, select: { supplierReminderMonths: true } }) : null;
  const n = row?.supplierReminderMonths;
  return Number.isInteger(n) && n >= 1 && n <= MAX_MONTHS ? n : 4;
}

export async function saveReminderMonths(db, shop, months, actor) {
  const n = Number.parseInt(months, 10);
  if (!Number.isInteger(n) || n < 1 || n > MAX_MONTHS) return { ok: false, error: "bad_request", message: `Use a whole number of months from 1 to ${MAX_MONTHS}.` };
  const who = { updatedById: actor?.id ?? null, updatedByName: actor?.name ?? null };
  await db.shopSetting.upsert({ where: { shop }, create: { shop, supplierReminderMonths: n, ...who }, update: { supplierReminderMonths: n, ...who } });
  return { ok: true, months: n };
}

const view = (r, months, today) => ({
  id: r.id, brandId: r.legacyBrandId, name: r.name, vendor: r.vendor ?? "", deliveryTime: r.deliveryTime ?? "", website: r.website ?? "", comments: r.comments ?? "",
  stockSource: r.stockSource, stockFrequency: r.stockFrequency, active: r.active,
  priceDate: r.priceDate ?? "", priceNote: r.priceNote ?? "", dataDate: r.dataDate ?? "", dataNote: r.dataNote ?? "",
  price: dueInfo(r.priceDate, months, today), data: dueInfo(r.dataDate, months, today),
});

/** { rows, months, vendors }: every supplier, with its next price and data reminder dates; vendors = the brand names on the Shopify products. */
export async function listMaster(db, shop, now = new Date()) {
  const [rows, months, vendors] = await Promise.all([
    db.supplierMaster.findMany({ where: { shop }, orderBy: { name: "asc" } }),
    loadReminderMonths(db, shop),
    db.shopVendor.findMany({ where: { shop }, select: { name: true }, orderBy: { name: "asc" } }),
  ]);
  const today = todayOf(now);
  return { rows: rows.map((r) => view(r, months, today)), months, vendors: [...new Set(vendors.map((v) => v.name))] };
}

async function logChange(db, shop, before, after, actor) {
  for (const kind of ["price", "data"]) {
    const [od, nd, on, nn] = [before?.[`${kind}Date`] ?? null, after[`${kind}Date`] ?? null, before?.[`${kind}Note`] ?? null, after[`${kind}Note`] ?? null];
    if (od === nd && on === nn) continue;
    await db.supplierDateLog.create({ data: { shop, masterId: after.id, kind, oldDate: od, newDate: nd, oldNote: on, newNote: nn, byName: actor?.name ?? null } });
  }
}

/** Saves one supplier (id given) or adds one (no id). Returns { ok, row } or { ok: false, error, message }. */
export async function saveMaster(db, shop, id, input, actor, now = new Date()) {
  const read = readMasterInput(input);
  if (read.error) return { ok: false, error: read.error, message: read.message };
  const data = { ...read.value, updatedByName: actor?.name ?? null };
  let before = null;
  let saved;
  if (id) {
    before = await db.supplierMaster.findFirst({ where: { shop, id } });
    if (!before) return { ok: false, error: "not_found", message: "That supplier was not found." };
    saved = await db.supplierMaster.update({ where: { id }, data });
  } else {
    saved = await db.supplierMaster.create({ data: { shop, ...data } });
  }
  await logChange(db, shop, before, saved, actor);
  return { ok: true, row: view(saved, await loadReminderMonths(db, shop), todayOf(now)) };
}

/**
 * A whole master sheet at once. Rows match a supplier by Brand ID (else by name); new ones are added; the Shopify brand name is linked when it
 * matches a brand on the products. Returns { ok, saved, created, unchanged, linked, rejected, rejectedCount } or { ok: false, error }.
 */
export async function importMaster(db, shop, rows, actor) {
  if (!Array.isArray(rows) || rows.length < 1) return { ok: false, error: "bad_request" };
  if (rows.length > MAX_ROWS) return { ok: false, error: "too_many_rows" };
  const { changes, rejected } = readSheetRows(rows);
  const [existing, vendors] = await Promise.all([db.supplierMaster.findMany({ where: { shop } }), db.shopVendor.findMany({ where: { shop }, select: { name: true } })]);
  const byId = new Map(existing.filter((e) => e.legacyBrandId != null).map((e) => [e.legacyBrandId, e]));
  const byName = new Map(existing.map((e) => [looseName(e.name), e]));
  const vendorsByLoose = new Map();
  for (const v of vendors) vendorsByLoose.set(looseName(v.name), vendorsByLoose.has(looseName(v.name)) ? null : v.name); // null = two brands read the same
  let created = 0, unchanged = 0, linked = 0, saved = 0;
  for (const c of changes) {
    const have = (c.brandId != null ? byId.get(c.brandId) : null) ?? byName.get(looseName(c.name));
    const { line, brandId, ...fields } = c;
    const patch = { ...fields, ...(brandId != null && !have?.legacyBrandId ? { legacyBrandId: brandId } : {}) };
    const vendor = have?.vendor ? null : vendorsByLoose.get(looseName(c.name)) ?? null;
    if (vendor) patch.vendor = vendor;
    if (!have) {
      const row = await db.supplierMaster.create({ data: { shop, legacyBrandId: brandId, updatedByName: actor?.name ?? null, ...patch } });
      await logChange(db, shop, null, row, actor);
      byName.set(looseName(row.name), row);
      if (brandId != null) byId.set(brandId, row);
      created += 1; saved += 1; if (vendor) linked += 1;
      continue;
    }
    const same = Object.entries(patch).every(([k, v]) => (have[k] ?? null) === (v ?? null));
    if (same) { unchanged += 1; continue; }
    const row = await db.supplierMaster.update({ where: { id: have.id }, data: { ...patch, updatedByName: actor?.name ?? null } });
    await logChange(db, shop, have, row, actor);
    saved += 1; if (vendor) linked += 1;
  }
  return { ok: true, saved, created, unchanged, linked, rejected: rejected.slice(0, 20), rejectedCount: rejected.length };
}

/** The changes to one supplier's price and data dates, newest first. */
export async function dateLog(db, shop, masterId) {
  const rows = await db.supplierDateLog.findMany({ where: { shop, masterId }, orderBy: { at: "desc" }, take: 50 });
  return rows.map((r) => ({ kind: r.kind, oldDate: r.oldDate, newDate: r.newDate, oldNote: r.oldNote, newNote: r.newNote, by: r.byName, at: r.at.toISOString() }));
}
