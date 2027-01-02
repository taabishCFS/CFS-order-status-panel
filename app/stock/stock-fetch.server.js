// The supplier-website side of stock automation: which suppliers the fetch worker should collect a file for, what it needs to log in, and what to do
// with the file (or the failure) it sends back. The worker is a separate program outside Render; it only ever talks to /api/worker with WORKER_SECRET.
import { readLogin } from "../orders/supplier-master.server.js";
import { credentialsFor, dueSuppliers } from "./stock-fetch-rules.js";
import { MAX_ATTACHMENT } from "./stock-mail.server.js";
import { fileKind } from "./stock-mail-rules.js";

const note = (s) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, 240);

export async function fetchSettings(db, shop) {
  const [row, suppliers] = await Promise.all([
    db.shopSetting.findFirst({ where: { shop }, select: { stockFetchOn: true } }),
    db.supplierMaster.findMany({ where: { shop, active: true, stockSource: "online" }, orderBy: { name: "asc" } }),
  ]);
  return {
    on: Boolean(row?.stockFetchOn),
    suppliers: suppliers.map((s) => ({
      id: s.id, name: s.name, brandId: s.legacyBrandId, frequency: s.stockFrequency, hasLogin: Boolean(s.loginUser || s.loginPassword),
      fetchedAt: s.stockFetchedAt?.toISOString() ?? null, triedAt: s.stockFetchTriedAt?.toISOString() ?? null, note: s.stockFetchNote ?? null, now: Boolean(s.stockFetchNow),
    })),
  };
}

export async function saveFetchSwitch(db, shop, on, actor) {
  const data = { stockFetchOn: Boolean(on), updatedById: actor?.id ?? null, updatedByName: actor?.name ?? null };
  await db.shopSetting.upsert({ where: { shop }, create: { shop, ...data }, update: data });
  return { ok: true };
}

/** A person asks for one supplier to be fetched at the worker's next run. */
export async function requestFetch(db, shop, supplierId) {
  const sup = await db.supplierMaster.findFirst({ where: { shop, id: supplierId } });
  if (!sup) return { ok: false, error: "not_found", message: "That supplier was not found." };
  if (sup.stockSource !== "online") return { ok: false, error: "bad_request", message: "Only suppliers whose stock source is online are fetched from their website." };
  await db.supplierMaster.update({ where: { id: sup.id }, data: { stockFetchNow: true, stockFetchTriedAt: null } });
  return { ok: true };
}

/** What the worker is asked to fetch: the due suppliers with their login (decrypted for this call only). Nothing while the switch is off. */
export async function workerJobs(db, shop, env = process.env, now = new Date()) {
  const set = await db.shopSetting.findFirst({ where: { shop }, select: { stockFetchOn: true } });
  if (!set?.stockFetchOn) return { on: false, jobs: [] };
  const rows = await db.supplierMaster.findMany({ where: { shop, active: true, stockSource: "online" } });
  const jobs = [];
  for (const s of dueSuppliers(rows, now)) {
    const login = (await readLogin(db, shop, s.id, env)) ?? { user: "", password: "" };
    jobs.push({ supplierId: s.id, brandId: s.legacyBrandId, name: s.name, website: s.website ?? "", credentials: credentialsFor(login.user, login.password) });
  }
  return { on: true, jobs };
}

/** The worker's answer for one supplier: a file (kept like mail that just arrived, so the automatic update picks it up) or the reason it failed. */
export async function acceptFetched(db, shop, { supplierId, filename, content, error }, now = new Date()) {
  const sup = await db.supplierMaster.findFirst({ where: { shop, id: supplierId } });
  if (!sup) return { ok: false, error: "not_found", message: "That supplier was not found." };
  if (error || !content?.length) {
    await db.supplierMaster.update({ where: { id: sup.id }, data: { stockFetchTriedAt: now, stockFetchNow: false, stockFetchNote: note(error || "The worker sent an empty file.") } });
    return { ok: true, stored: false };
  }
  const name = String(filename ?? "").replace(/[\\/]/g, "_").slice(0, 200);
  const kind = fileKind(name);
  if (!kind) return { ok: false, error: "bad_request", message: "The file type is not CSV, Excel or PDF." };
  if (content.length > MAX_ATTACHMENT) return { ok: false, error: "bad_request", message: "The file is too large." };
  await db.stockMailFile.create({
    data: { shop, supplierId: sup.id, mailbox: "website", messageId: `web-${sup.id}-${now.getTime()}`, fromAddr: "website fetch", subject: `Fetched from the ${sup.name} website`, receivedAt: now, filename: name, kind, size: content.length, content, status: "new", note: null },
  });
  await db.supplierMaster.update({ where: { id: sup.id }, data: { stockFetchedAt: now, stockFetchTriedAt: now, stockFetchNow: false, stockFetchNote: "Fetched." } });
  return { ok: true, stored: true };
}

const WAITING = (s) => s.stockSpecial;

/** Files a converter must turn into the standard layout: a supplier with its own layout, or a PDF / old .xls. Content is sent so the worker needs no database. */
export async function convertJobs(db, shop, { max = 5 } = {}) {
  const set = await db.shopSetting.findFirst({ where: { shop }, select: { stockMailOn: true } });
  if (!set?.stockMailOn) return { jobs: [] };
  const suppliers = await db.supplierMaster.findMany({ where: { shop, active: true } });
  const byId = new Map(suppliers.map((s) => [s.id, s]));
  const files = await db.stockMailFile.findMany({ where: { shop, status: "new", supplierId: { not: null } }, orderBy: { receivedAt: "desc" } });
  const jobs = [];
  for (const f of files) {
    const s = byId.get(f.supplierId);
    if (!s || f.mailbox === "converted") continue;
    if (!(WAITING(s) || f.kind === "pdf" || f.kind === "xls")) continue;
    jobs.push({ fileId: f.id, supplierId: s.id, brandId: s.legacyBrandId, name: s.name, special: Boolean(s.stockSpecial), filename: f.filename, kind: f.kind, base64: Buffer.from(f.content).toString("base64") });
    if (jobs.length >= max) break;
  }
  return { jobs };
}

/** The worker's converted file (standard layout CSV) replaces the original: same supplier and arrival time, ready for the automatic update. */
export async function acceptConverted(db, shop, { fileId, filename, content, error }, now = new Date()) {
  const orig = await db.stockMailFile.findFirst({ where: { shop, id: fileId } });
  if (!orig) return { ok: false, error: "not_found", message: "That file was not found." };
  if (error || !content?.length) {
    await db.stockMailFile.update({ where: { id: orig.id }, data: { note: `Not converted: ${note(error || "empty result")}` } });
    return { ok: true, stored: false };
  }
  const name = String(filename ?? `${orig.filename}.csv`).replace(/[\\/]/g, "_").slice(0, 200);
  if (fileKind(name) !== "csv") return { ok: false, error: "bad_request", message: "A converted file must be a CSV." };
  await db.stockMailFile.create({
    data: { shop, supplierId: orig.supplierId, mailbox: "converted", messageId: `conv-${orig.id}`, fromAddr: orig.fromAddr, subject: orig.subject, receivedAt: orig.receivedAt, filename: name, kind: "csv", size: content.length, content, status: "new", note: `Converted from ${orig.filename}.` },
  });
  await db.stockMailFile.update({ where: { id: orig.id }, data: { status: "ignored", note: `Converted to ${name}.` } });
  return { ok: true, stored: true };
}
