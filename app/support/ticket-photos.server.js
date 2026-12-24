// Photos on tickets: staff must add at least one photo to a replacement order, a supplier ticket, or a ticket about damage, a fault or a missing or wrong item.
// The browser uploads each photo to a Shopify staging address (see stageTicketPhoto); the server then makes them Shopify Files and records them on the ticket.
import { readDamageStage, stageDamage } from "../orders/damage-items.server.js";
import { CREATE, NODES, run } from "../orders/service-issues.server.js";

export const MAX_TICKET_PHOTOS = 8;
const STAGED = /^https:\/\/[a-z0-9.-]+\.(googleapis\.com|shopify\.com|shopifycdn\.com)\//;
/** Ticket topics that cannot be saved without a photo. */
export const PHOTO_TOPICS = ["damage", "replacement", "missing"];
export const TOPICS = [
  { value: "damage", label: "Damaged or faulty item", photos: true }, { value: "replacement", label: "Replacement", photos: true }, { value: "missing", label: "Missing or wrong item", photos: true },
  { value: "delivery", label: "Delivery" }, { value: "payment", label: "Payment or refund" }, { value: "other", label: "Other enquiry" },
];
export const topicLabel = (v) => TOPICS.find((t) => t.value === v)?.label ?? "";

/** Reads the photos a form sent: [{ resourceUrl, filename }]. With `required`, at least one is needed. Returns { value } or { error }. */
export function readPhotos(list, { required = false } = {}) {
  const items = Array.isArray(list) ? list : [];
  if (items.length > MAX_TICKET_PHOTOS) return { error: "too_many_photos" };
  const value = [];
  for (const p of items) {
    if (typeof p?.resourceUrl !== "string" || !STAGED.test(p.resourceUrl)) return { error: "bad_photo" };
    value.push({ resourceUrl: p.resourceUrl, filename: typeof p.filename === "string" ? p.filename.slice(-150) : "" });
  }
  if (required && value.length === 0) return { error: "photos_needed" };
  return { value };
}

/** Where the browser should upload one photo: { ok, target } (same as the Damage Items photo). */
export function stageTicketPhoto(graphql, body) {
  const read = readDamageStage(body);
  return read.error ? { ok: false, error: read.error } : stageDamage(graphql, read.value);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Makes the uploaded photos Shopify Files. Waits a few seconds for their links. Returns [{ fileId, fileUrl, filename }] or throws with Shopify's message. */
export async function makeFiles(graphql, photos, alt, { wait = true } = {}) {
  if (!photos.length) return [];
  const out = (await run(graphql, CREATE, { files: photos.map((p) => ({ originalSource: p.resourceUrl, contentType: "IMAGE", alt: String(alt).slice(0, 500), ...(p.filename ? { filename: p.filename } : {}) })) })).fileCreate;
  if (out.userErrors?.length || !out.files?.length) throw new Error(out.userErrors?.map((e) => e.message).join("; ") || "Shopify did not accept the photos.");
  let files = out.files.map((f, i) => ({ fileId: f.id, fileUrl: f.image?.url ?? null, filename: photos[i]?.filename ?? "" }));
  for (let tries = 0; wait && tries < 4 && files.some((f) => !f.fileUrl); tries += 1) {
    await sleep(1000);
    try {
      const nodes = (await run(graphql, NODES, { ids: files.filter((f) => !f.fileUrl).map((f) => f.fileId) })).nodes ?? [];
      const urls = new Map(nodes.filter((n) => n?.image?.url).map((n) => [n.id, n.image.url]));
      files = files.map((f) => ({ ...f, fileUrl: f.fileUrl ?? urls.get(f.fileId) ?? null }));
    } catch { break; }
  }
  return files;
}

/** Records the files on a ticket. */
export async function saveAttachments(db, shop, ticketId, files, actor) {
  for (const f of files) await db.supportAttachment.create({ data: { shop, ticketId, fileId: f.fileId, fileUrl: f.fileUrl ?? null, filename: f.filename ?? "", addedBy: actor?.name ?? "" } });
  return files.length;
}

/** The photos of a ticket, with links filled in for any Shopify has finished processing since. */
export async function ticketPhotos(db, graphql, shop, ticketId) {
  const list = await db.supportAttachment.findMany({ where: { shop, ticketId }, orderBy: { createdAt: "asc" } });
  const waiting = list.filter((p) => !p.fileUrl);
  if (waiting.length && graphql) {
    try {
      const nodes = (await run(graphql, NODES, { ids: waiting.map((p) => p.fileId).slice(0, 100) })).nodes ?? [];
      const urls = new Map(nodes.filter((n) => n?.image?.url).map((n) => [n.id, n.image.url]));
      for (const p of waiting) if (urls.has(p.fileId)) { p.fileUrl = urls.get(p.fileId); await db.supportAttachment.update({ where: { id: p.id }, data: { fileUrl: p.fileUrl } }); }
    } catch { /* shown as "processing" until the next load */ }
  }
  return list.map((p) => ({ id: p.id, url: p.fileUrl, filename: p.filename, addedBy: p.addedBy, createdAt: p.createdAt }));
}

/** Adds "Photos:" with the links to a message that goes to someone outside (a supplier). */
export const withPhotoLinks = (text, files) => {
  const links = files.map((f) => f.fileUrl).filter(Boolean);
  return links.length ? `${text}\n\nPhotos:\n${links.join("\n")}` : text;
};
