// Automatic stock updates: a list that arrived from a CONFIRMED supplier (status "new", never a guess) is read, previewed and applied without a
// person, when the switch on the Stock mail page is on. Only lists that arrived after the switch was turned on; only the newest list of a
// supplier (older ones are set aside so an old list never overwrites a newer one). Anything unclear is left for a person with a note saying why.
import { cleanMapping } from "./stock-mail-rules.js";
import { fileRows, openFile, markUsed } from "./stock-mail.server.js";
import { readMailConfig } from "../email/config.server.js";
import { previewStock, startStockRun } from "./stock-run.server.js";
import { queueMissingExtra } from "./supplier-emails.server.js";

const ACTOR = { id: null, name: "Automatic" };
const hold = (db, id, note) => db.stockMailFile.update({ where: { id }, data: { note } });

/** One file: returns { applied: true } or { held: reason }. */
async function applyOne(db, shop, file, { getAdmin, max, env, wait }) {
  const sup = await db.supplierMaster.findFirst({ where: { id: file.supplierId, shop } });
  if (!sup) return { held: "The supplier was not found." };
  if (sup.stockSpecial && file.mailbox !== "converted") return { held: "This supplier needs its own converter: check it by hand." };
  if ((file.kind === "pdf" || file.kind === "xls") && file.mailbox !== "converted") return { held: "This file type cannot be read yet: check it by hand." };
  const opened = await openFile(db, shop, file.id);
  if (!opened.ok) return { held: opened.message };
  if (opened.source === "none") return { held: "The columns are not clear: open the file, choose them and save." };
  if (opened.problems.length) return { held: opened.problems[0] };
  if (!opened.rows) return { held: "No row of the file has a product code." };
  if (opened.source === "auto" && !cleanMapping(sup.stockMapping)) {
    await db.supplierMaster.update({ where: { id: sup.id }, data: { stockMapping: opened.mapping } }); // the detected columns are kept for next time
  }
  const got = await fileRows(db, shop, file.id);
  if (!got.ok) return { held: got.message };
  const prev = await previewStock(db, shop, { supplierId: sup.id, rows: got.rows, getAdmin, env });
  if (!prev.ok) return { held: prev.message };
  if (!prev.on) return { held: "Stock updates are switched off on the Stock update page." };
  const bad = prev.stores.find((s) => s.error);
  if (bad) return { held: `${bad.shop}: ${bad.error}` };
  const usable = prev.stores.filter((s) => !s.readOnly);
  if (!usable.length) return { held: "No store to update is writable." };
  const matched = Math.max(...usable.map((s) => s.counts.matched));
  const changed = Math.max(...usable.map((s) => s.counts.changed));
  if (!matched) return { held: "No product code in the file matched a Shopify variant: check the codes and the brand." };
  if (max && changed > max) return { held: `It would change ${changed} variants, more than the limit of ${max}: check it by hand.` };
  const run = await startStockRun(db, shop, { supplierId: sup.id, rows: got.rows, getAdmin, actor: ACTOR, env, wait });
  if (!run.ok) return { held: run.message };
  await markUsed(db, shop, file.id, ACTOR);
  await db.stockMailFile.update({ where: { id: file.id }, data: { note: `Applied automatically: ${changed} variants changed.` } });
  // Tell the supplier which products did not match (only when the supplier emails switch is on). Never stops the update.
  try { await queueMissingExtra(db, shop, sup, { notInList: usable[0].notInList ?? [], notInShopify: usable[0].notInShopify ?? [] }, { config: readMailConfig(env) }); } catch (e) { console.error("Missing/extra email failed", e?.message ?? e); }
  return { applied: true, changed };
}

export async function autoApplyStock(db, shop, { getAdmin, env = process.env, wait = false } = {}) {
  const set = await db.shopSetting.findFirst({ where: { shop }, select: { stockMailOn: true, stockMailAuto: true, stockMailAutoSince: true, stockAutoMax: true } });
  if (!set?.stockMailOn || !set.stockMailAuto || !set.stockMailAutoSince) return { ok: true, off: true, applied: 0, held: 0 };
  const files = await db.stockMailFile.findMany({
    where: { shop, status: "new", supplierId: { not: null }, receivedAt: { gte: set.stockMailAutoSince } },
    orderBy: { receivedAt: "desc" },
    select: { id: true, supplierId: true, kind: true, mailbox: true, receivedAt: true, filename: true },
  });
  const seen = new Set();
  let applied = 0;
  let held = 0;
  let setAside = 0;
  for (const f of files) {
    if (seen.has(f.supplierId)) {
      await db.stockMailFile.update({ where: { id: f.id }, data: { status: "ignored", note: "A newer list from this supplier arrived, so this one was not used." } });
      setAside += 1;
      continue;
    }
    seen.add(f.supplierId);
    let out;
    try { out = await applyOne(db, shop, f, { getAdmin, max: set.stockAutoMax, env, wait }); } catch (e) { out = { held: String(e?.message ?? e).slice(0, 200) }; }
    if (out.applied) applied += 1;
    else { held += 1; await hold(db, f.id, `Not applied automatically: ${out.held}`); }
  }
  return { ok: true, applied, held, setAside };
}
