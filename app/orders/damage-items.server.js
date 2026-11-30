// Damage Item(s) (legacy order_attachments, damageList.inc and the order page's "Damage Items" box): a photo of a damaged order item,
// with how many are damaged and why. The photo is kept in Shopify Files, like the Service Issue Report photos.
import { CREATE, DELETE, IMAGE_TYPES, MAX_PHOTO_BYTES, NODES, STAGE, run } from "./service-issues.server.js";

export const PAGE_SIZE = 50;
export const MAX_ALL = 2000;
const REASON_MAX = 1000;
const STAGED = /^https:\/\/[a-z0-9.-]+\.(googleapis\.com|shopify\.com|shopifycdn\.com)\//;

const row = (d) => ({
  id: d.id, orderId: d.orderId, orderName: d.orderName, lineId: d.lineId, title: d.title, sku: d.sku, brand: d.vendor,
  qty: d.qty, reason: d.reason, fileId: d.fileId, url: d.fileUrl, addedBy: d.addedBy, createdAt: d.createdAt,
});

/** Photos still being processed by Shopify have no link yet: look them up and keep the links found. */
async function fillLinks(db, graphql, list) {
  const waiting = list.filter((d) => !d.fileUrl).map((d) => d.fileId);
  if (!waiting.length) return list;
  let nodes = [];
  try {
    nodes = (await run(graphql, NODES, { ids: waiting.slice(0, 250) })).nodes ?? [];
  } catch {
    return list; // shown as "processing" until the next load
  }
  const urlOf = new Map(nodes.filter((n) => n?.image?.url).map((n) => [n.id, n.image.url]));
  for (const d of list) {
    if (d.fileUrl || !urlOf.has(d.fileId)) continue;
    d.fileUrl = urlOf.get(d.fileId);
    await db.damageItem.update({ where: { id: d.id }, data: { fileUrl: d.fileUrl } });
  }
  return list;
}

/** The damage photos of one order, oldest first (the order page's box). */
export async function orderDamage(db, graphql, shop, orderId) {
  const list = await db.damageItem.findMany({ where: { shop, orderId }, orderBy: { id: "asc" } });
  return { items: (await fillLinks(db, graphql, list)).map(row) };
}

/** Reads ?brand=&q=&page=&all=1. */
export function parseDamageParams(sp) {
  const page = Number(sp.get("page"));
  return {
    brand: (sp.get("brand") ?? "").trim().slice(0, 100),
    q: (sp.get("q") ?? "").trim().replace(/^#/, "").slice(0, 80),
    page: Number.isInteger(page) && page >= 1 ? Math.min(page, 100000) : 1,
    all: sp.get("all") === "1",
  };
}

/** The Damage Item(s) list, newest first: { rows, total, page, pageCount, size, brands, capped } */
export async function listDamage(db, graphql, shop, p) {
  const and = [{ shop }];
  if (p.brand) and.push({ vendor: { equals: p.brand, mode: "insensitive" } });
  if (p.q) and.push({ OR: ["orderName", "title", "sku", "reason"].map((k) => ({ [k]: { contains: p.q, mode: "insensitive" } })) });
  const where = { AND: and };
  const total = await db.damageItem.count({ where });
  const size = p.all ? MAX_ALL : PAGE_SIZE;
  const pageCount = Math.max(1, Math.ceil(total / size));
  const page = p.all ? 1 : Math.min(p.page, pageCount);
  const list = await db.damageItem.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * size, take: size });
  const brands = (await db.damageItem.findMany({ where: { shop, vendor: { not: null } }, select: { vendor: true }, distinct: ["vendor"] }))
    .map((b) => b.vendor.trim()).filter(Boolean);
  return {
    rows: (await fillLinks(db, graphql, list)).map(row),
    total, page, pageCount, size,
    brands: [...new Map(brands.map((b) => [b.toLowerCase(), b])).values()].sort((a, b) => a.localeCompare(b)),
    capped: p.all && total > MAX_ALL,
  };
}

/** Checks a photo before upload: { filename, mimeType, size }. */
export function readDamageStage(body) {
  const filename = typeof body?.filename === "string" ? body.filename.trim().slice(-150) : "";
  const size = Number(body?.size);
  if (!filename) return { error: "bad_request" };
  if (!IMAGE_TYPES.includes(body?.mimeType)) return { error: "not_image" };
  if (!Number.isInteger(size) || size < 1 || size > MAX_PHOTO_BYTES) return { error: "too_big" };
  return { value: { filename, mimeType: body.mimeType, size } };
}

/** Asks Shopify where the browser should upload the photo: { ok, target: { url, resourceUrl, parameters } }. */
export async function stageDamage(graphql, { filename, mimeType, size }) {
  const out = (await run(graphql, STAGE, { input: [{ filename, mimeType, resource: "IMAGE", httpMethod: "POST", fileSize: String(size) }] })).stagedUploadsCreate;
  if (out.userErrors.length || !out.stagedTargets?.[0]) return { ok: false, error: "shopify", message: out.userErrors.map((e) => e.message).join("; ") };
  return { ok: true, target: out.stagedTargets[0] };
}

/** Checks the Add: { lineId, qty, reason, resourceUrl, filename }. */
export function readDamageAdd(body) {
  const lineId = typeof body?.lineId === "string" ? body.lineId.trim() : "";
  const qty = Number(body?.qty);
  const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, REASON_MAX) : "";
  const resourceUrl = typeof body?.resourceUrl === "string" ? body.resourceUrl : "";
  if (!lineId) return { error: "no_item" };
  if (!Number.isInteger(qty) || qty < 1) return { error: "bad_qty" };
  if (!STAGED.test(resourceUrl)) return { error: "no_photo" };
  return { value: { lineId, qty, reason: reason || null, resourceUrl, filename: typeof body?.filename === "string" ? body.filename.slice(-150) : "" } };
}

/** Makes the uploaded photo a Shopify file and records the damage. { ok, item } or { ok: false, error }. */
export async function addDamage(db, graphql, shop, orderId, { lineId, qty, reason, resourceUrl, filename }, staff) {
  const line = await db.orderLine.findFirst({ where: { shop, orderId, lineId }, select: { title: true, sku: true, vendor: true, quantity: true } });
  if (!line) return { ok: false, error: "no_item" };
  if (qty > line.quantity) return { ok: false, error: "too_many" };
  const order = await db.order.findFirst({ where: { shop, orderId }, select: { name: true } });
  const orderName = order?.name ?? "";
  const out = (await run(graphql, CREATE, { files: [{ originalSource: resourceUrl, contentType: "IMAGE", alt: `Damage ${orderName} ${line.title}`.slice(0, 500), ...(filename ? { filename } : {}) }] })).fileCreate;
  const file = out.files?.[0];
  if (out.userErrors.length || !file) return { ok: false, error: "shopify", message: out.userErrors.map((e) => e.message).join("; ") };
  const made = await db.damageItem.create({
    data: { shop, orderId, orderName, lineId, title: line.title, sku: line.sku, vendor: line.vendor, qty, reason, fileId: file.id, fileUrl: file.image?.url ?? null, addedBy: staff.name },
  });
  return { ok: true, item: row(made) };
}

/** Checks a delete: { remove: [ids] }. */
export function readDamageRemove(body) {
  if (!Array.isArray(body?.remove)) return { error: "bad_request" };
  const ids = [...new Set(body.remove.map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 200);
  return ids.length ? { value: ids } : { error: "nothing_selected" };
}

/** Deletes the records and their photos in Shopify Files. A photo someone already deleted in Shopify does not stop it. { ok, count } */
export async function removeDamage(db, graphql, shop, ids) {
  const found = await db.damageItem.findMany({ where: { shop, id: { in: ids } }, select: { id: true, fileId: true } });
  if (!found.length) return { ok: false, error: "not_found" };
  const out = (await run(graphql, DELETE, { ids: found.map((d) => d.fileId) })).fileDelete;
  if (out.userErrors.length && !out.userErrors.every((e) => /not exist|not found/i.test(e.message))) return { ok: false, error: "shopify", message: out.userErrors.map((e) => e.message).join("; ") };
  const r = await db.damageItem.deleteMany({ where: { shop, id: { in: found.map((d) => d.id) } } });
  return { ok: true, count: r.count };
}
