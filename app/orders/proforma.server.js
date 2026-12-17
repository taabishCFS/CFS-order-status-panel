// Bulk supplier proforma upload: one file linked to many order lines (and/or whole orders). It then shows in each order's
// Supplier Invoice Update box. The file is uploaded from the browser to a staged Shopify target (see order-notes.server.js) and kept in Shopify Files.
import { CREATE, NODES, kindOf, linkOf, readNoteStage } from "./order-notes.server.js";
import { run } from "./service-issues.server.js";

export const MAX_TARGETS = 500;
const STAGED = /^https:\/\/[a-z0-9.-]+\.(googleapis\.com|shopify\.com|shopifycdn\.com)\//;
const LINE_ID = /^gid:\/\/shopify\/LineItem\/\d{1,20}$/;
const ORDER_ID = /^gid:\/\/shopify\/Order\/\d{1,20}$/;
const ids = (v, re) => (v === undefined ? [] : Array.isArray(v) && v.length <= MAX_TARGETS && v.every((x) => typeof x === "string" && re.test(x)) ? [...new Set(v)] : null);

/** Reads { file: { resourceUrl, filename, mimeType, size }, lineIds?, orderIds? }. Needs at least one line or order. */
export function readProformaAdd(body) {
  const stage = readNoteStage(body?.file);
  if (stage.error) return { error: stage.error };
  if (!STAGED.test(String(body.file?.resourceUrl ?? ""))) return { error: "no_file" };
  const lineIds = ids(body.lineIds, LINE_ID);
  const orderIds = ids(body.orderIds, ORDER_ID);
  if (lineIds === null || orderIds === null) return { error: "bad_request" };
  if (lineIds.length + orderIds.length === 0) return { error: "nothing_picked" };
  return { value: { file: { ...stage.value, resourceUrl: body.file.resourceUrl }, lineIds, orderIds } };
}

const shopFilter = (shops) => (Array.isArray(shops) ? { in: shops } : shops);

/**
 * Makes the file a Shopify file (in `shop`, the store the person is signed in to) and links it to every picked line and order that exists.
 * `readShops` (a shop or a list) says whose orders may be picked: a linked store's orders can carry the file, and each link keeps its own store.
 */
export async function addProforma(db, graphql, shop, { file, lineIds, orderIds }, staff, readShops = shop) {
  const where = shopFilter(readShops);
  const lines = lineIds.length ? await db.orderLine.findMany({ where: { shop: where, lineId: { in: lineIds } }, select: { lineId: true, orderId: true, shop: true } }) : [];
  const orders = orderIds.length ? await db.order.findMany({ where: { shop: where, orderId: { in: orderIds } }, select: { orderId: true, shop: true } }) : [];
  const links = [
    ...lines.map((l) => ({ shop: l.shop ?? shop, orderId: l.orderId, lineId: l.lineId })),
    ...orders.map((o) => ({ shop: o.shop ?? shop, orderId: o.orderId, lineId: null })),
  ];
  if (links.length === 0) return { ok: false, error: "nothing_found" };
  const out = (await run(graphql, CREATE, { files: [{ originalSource: file.resourceUrl, contentType: kindOf(file.mimeType), filename: file.filename, alt: `Proforma ${file.filename}`.slice(0, 500) }] })).fileCreate;
  if (out.userErrors.length || out.files?.length !== 1) return { ok: false, error: "shopify", message: out.userErrors.map((e) => e.message).join("; ") || "Shopify did not accept the file." };
  const row = await db.proformaFile.create({
    data: { shop, fileId: out.files[0].id, filename: file.filename, mimeType: file.mimeType, size: file.size, uploadedById: staff.id ?? null, uploadedByName: staff.name, links: { create: links } },
  });
  return { ok: true, id: row.id, linkedLines: lines.length, linkedOrders: orders.length, skipped: lineIds.length + orderIds.length - links.length };
}

/**
 * The proforma files shown on one order: [{ id, filename, url, uploadedByName, createdAt, links: [{ id, lineId }] }], newest first.
 * A file uploaded from another linked store shows too; `graphqlFor(shop)` gives the client of the store that holds a file, to find its link.
 */
export async function listOrderProformas(db, graphql, shop, orderId, graphqlFor = async () => graphql) {
  const files = await db.proformaFile.findMany({
    where: { links: { some: { orderId, shop } } },
    orderBy: { id: "desc" },
    include: { links: { where: { orderId }, select: { id: true, lineId: true } } },
  });
  const waiting = files.filter((f) => !f.fileUrl);
  for (const owner of new Set(waiting.map((f) => f.shop ?? shop))) {
    const mine = waiting.filter((f) => (f.shop ?? shop) === owner);
    try {
      const nodes = (await run(await graphqlFor(owner), NODES, { ids: mine.map((f) => f.fileId) })).nodes ?? [];
      const urlOf = new Map(nodes.filter((n) => linkOf(n)).map((n) => [n.id, linkOf(n)]));
      for (const f of mine) {
        if (!urlOf.has(f.fileId)) continue;
        f.fileUrl = urlOf.get(f.fileId);
        await db.proformaFile.update({ where: { id: f.id }, data: { fileUrl: f.fileUrl } });
      }
    } catch { /* shown as "processing" until the next load */ }
  }
  return files.map((f) => ({ id: f.id, filename: f.filename, size: f.size, url: f.fileUrl, uploadedByName: f.uploadedByName, createdAt: new Date(f.createdAt).toISOString(), links: f.links }));
}

/** Removes one link (the file stays in Shopify Files and on its other orders). */
export async function removeProformaLink(db, shop, linkId) {
  const done = await db.proformaLink.deleteMany({ where: { id: linkId, shop: shopFilter(shop) } });
  return done.count === 1;
}
