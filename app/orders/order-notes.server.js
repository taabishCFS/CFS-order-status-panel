// Internal notes on an order (the legacy order page's Internal Notes box): text and/or files, shown as a thread, never sent to the customer.
// Files are kept in Shopify Files, uploaded from the browser to a staged target, like the damage photos.
import { run } from "./service-issues.server.js";

export const NOTE_MAX = 5000;
export const MAX_FILES = 10;
export const MAX_TOTAL_BYTES = 20 * 1024 * 1024;
export const ALLOWED_TYPES = [
  "image/jpeg", "image/png", "image/gif", "image/webp", "image/heic",
  "application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/csv", "text/plain", "video/mp4", "video/quicktime",
];
const STAGED = /^https:\/\/[a-z0-9.-]+\.(googleapis\.com|shopify\.com|shopifycdn\.com)\//;

const STAGE = `#graphql
mutation NoteStage($input: [StagedUploadInput!]!) {
  stagedUploadsCreate(input: $input) {
    stagedTargets { url resourceUrl parameters { name value } }
    userErrors { field message }
  }
}`;
export const CREATE = `#graphql
mutation NoteFiles($files: [FileCreateInput!]!) {
  fileCreate(files: $files) {
    files { id fileStatus }
    userErrors { field message }
  }
}`;
export const NODES = `#graphql
query NoteFileLinks($ids: [ID!]!) {
  nodes(ids: $ids) {
    id
    ... on MediaImage { image { url } }
    ... on GenericFile { url }
    ... on Video { originalSource { url } }
  }
}`;

/** The kind Shopify files this under: IMAGE, VIDEO or FILE. */
export const kindOf = (mimeType) => (mimeType.startsWith("image/") ? "IMAGE" : mimeType.startsWith("video/") ? "VIDEO" : "FILE");

export const linkOf = (n) => n?.image?.url ?? n?.url ?? n?.originalSource?.url ?? null;

const shape = (n) => ({
  id: n.id, text: n.text, authorName: n.authorName, createdAt: n.createdAt,
  files: n.files.map((f) => ({ id: f.id, filename: f.filename, mimeType: f.mimeType, size: f.size, url: f.fileUrl })),
});

/** Files Shopify was still processing have no link yet: look them up and keep the links found. */
async function fillLinks(db, graphql, notes) {
  const waiting = notes.flatMap((n) => n.files).filter((f) => !f.fileUrl);
  if (!waiting.length) return;
  let nodes = [];
  try {
    nodes = (await run(graphql, NODES, { ids: waiting.map((f) => f.fileId).slice(0, 250) })).nodes ?? [];
  } catch {
    return; // shown as "processing" until the next load
  }
  const urlOf = new Map(nodes.filter((n) => linkOf(n)).map((n) => [n.id, linkOf(n)]));
  for (const f of waiting) {
    if (!urlOf.has(f.fileId)) continue;
    f.fileUrl = urlOf.get(f.fileId);
    await db.orderNoteFile.update({ where: { id: f.id }, data: { fileUrl: f.fileUrl } });
  }
}

/** The notes of one order, oldest first (the legacy thread). */
export async function listOrderNotes(db, graphql, shop, orderId) {
  const notes = await db.orderNote.findMany({ where: { shop, orderId }, orderBy: { id: "asc" }, include: { files: { orderBy: { id: "asc" } } } });
  await fillLinks(db, graphql, notes);
  return { notes: notes.map(shape) };
}

/** Checks a file before upload: { filename, mimeType, size }. */
export function readNoteStage(body) {
  const filename = typeof body?.filename === "string" ? body.filename.trim().slice(-150) : "";
  const size = Number(body?.size);
  if (!filename) return { error: "bad_request" };
  if (!ALLOWED_TYPES.includes(body?.mimeType)) return { error: "bad_type" };
  if (!Number.isInteger(size) || size < 1 || size > MAX_TOTAL_BYTES) return { error: "too_big" };
  return { value: { filename, mimeType: body.mimeType, size } };
}

/** Asks Shopify where the browser should upload one file: { ok, target: { url, resourceUrl, parameters } }. */
export async function stageNoteFile(graphql, { filename, mimeType, size }) {
  const out = (await run(graphql, STAGE, { input: [{ filename, mimeType, resource: kindOf(mimeType), httpMethod: "POST", fileSize: String(size) }] })).stagedUploadsCreate;
  if (out.userErrors.length || !out.stagedTargets?.[0]) return { ok: false, error: "shopify", message: out.userErrors.map((e) => e.message).join("; ") };
  return { ok: true, target: out.stagedTargets[0] };
}

/** Checks a note: { text, files: [{ resourceUrl, filename, mimeType, size }] }. Needs text or at least one file. */
export function readNoteAdd(body) {
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (text.length > NOTE_MAX) return { error: "too_long" };
  const raw = Array.isArray(body?.files) ? body.files : [];
  if (raw.length > MAX_FILES) return { error: "too_many_files" };
  const files = [];
  for (const f of raw) {
    const stage = readNoteStage(f);
    if (stage.error) return { error: stage.error };
    if (!STAGED.test(String(f?.resourceUrl ?? ""))) return { error: "no_file" };
    files.push({ ...stage.value, resourceUrl: f.resourceUrl });
  }
  if (files.reduce((n, f) => n + f.size, 0) > MAX_TOTAL_BYTES) return { error: "too_big" };
  if (!text && files.length === 0) return { error: "empty" };
  return { value: { text, files } };
}

/** Makes the uploaded files Shopify files and records the note. { ok, note } or { ok: false, error }. */
export async function addOrderNote(db, graphql, shop, orderId, { text, files }, staff) {
  const order = await db.order.findFirst({ where: { shop, orderId }, select: { name: true } });
  let created = [];
  if (files.length) {
    const out = (await run(graphql, CREATE, { files: files.map((f) => ({ originalSource: f.resourceUrl, contentType: kindOf(f.mimeType), filename: f.filename, alt: `Note ${order?.name ?? ""} ${f.filename}`.slice(0, 500) })) })).fileCreate;
    if (out.userErrors.length || (out.files?.length ?? 0) !== files.length) return { ok: false, error: "shopify", message: out.userErrors.map((e) => e.message).join("; ") || "Shopify did not accept every file." };
    created = out.files;
  }
  const note = await db.orderNote.create({
    data: {
      shop, orderId, orderName: order?.name ?? "", text, authorId: staff.id ?? null, authorName: staff.name,
      files: { create: files.map((f, i) => ({ fileId: created[i].id, filename: f.filename, mimeType: f.mimeType, size: f.size })) },
    },
    include: { files: { orderBy: { id: "asc" } } },
  });
  return { ok: true, note: shape(note) };
}
