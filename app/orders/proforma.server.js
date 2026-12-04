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

/** Makes the file a Shopify file and links it to every picked line and order that exists. */
export async function addProforma(db, graphql, shop, { file, lineIds, orderIds }, staff) {
  const lines = lineIds.length ? await db.orderLine.findMany({ where: { shop, lineId: { in: lineIds } }, select: { lineId: true, orderId: true } }) : [];
  const orders = orderIds.length ? await db.order.findMany({ where: { shop, orderId: { in: orderIds } }, select: { orderId: true } }) : [];
  const links = [
    ...lines.map((l) => ({ shop, orderId: l.orderId, lineId: l.lineId })),
    ...orders.map((o) => ({ shop, orderId: o.orderId, lineId: null })),
  ];
  if (links.length === 0) return { ok: false, error: "nothing_found" };
  const out = (await run(graphql, CREATE, { files: [{ originalSource: file.resourceUrl, contentType: kindOf(file.mimeType), filename: file.filename, alt: `Proforma ${file.filename}`.slice(0, 500) }] })).fileCreate;
  if (out.userErrors.length || out.files?.length !== 1) return { ok: false, error: "shopify", message: out.userErrors.map((e) => e.message).join("; ") || "Shopify did not accept the file." };
  const row = await db.proformaFile.create({
    data: { shop, fileId: out.files[0].id, filename: file.filename, mimeType: file.mimeType, size: file.size, uploadedById: staff.id ?? null, uploadedByName: staff.name, links: { create: links } },
  });
  return { ok: true, id: row.id, linkedLines: lines.length, linkedOrders: orders.length, skipped: lineIds.length + orderIds.length - links.length };
}

/** The proforma files shown on one order: [{ id, filename, url, uploadedByName, createdAt, links: [{ id, lineId }] }], newest first. */
export async function listOrderProformas(db, graphql, shop, orderId) {
  const files = await db.proformaFile.findMany({
    where: { shop, links: { some: { orderId } } },
    orderBy: { id: "desc" },
    include: { links: { where: { orderId }, select: { id: true, lineId: true } } },
  });
  const waiting = files.filter((f) => !f.fileUrl);
  if (waiting.length) {
    try {
      const nodes = (await run(graphql, NODES, { ids: waiting.map((f) => f.fileId) })).nodes ?? [];
      const urlOf = new Map(nodes.filter((n) => linkOf(n)).map((n) => [n.id, linkOf(n)]));
      for (const f of waiting) {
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
  const done = await db.proformaLink.deleteMany({ where: { id: linkId, shop } });
  return done.count === 1;
}
