// A site's logo, uploaded by staff on Settings and kept in Shopify Files (Content > Files). The browser sends the file to a staged
// target; this makes it a Shopify file, waits for its public link and saves that link as the site's logo (EmailSite.logoUrl).
import { run } from "../orders/service-issues.server.js";
import { setBrandEmail } from "./brand-emails.server.js";

export const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
export const LOGO_MAX_BYTES = 2 * 1024 * 1024;
const STAGED = /^https:\/\/[a-z0-9.-]+\.(googleapis\.com|shopify\.com|shopifycdn\.com)\//;

const STAGE = `#graphql
mutation LogoStage($input: [StagedUploadInput!]!) {
  stagedUploadsCreate(input: $input) { stagedTargets { url resourceUrl parameters { name value } } userErrors { field message } }
}`;
const CREATE = `#graphql
mutation LogoFile($files: [FileCreateInput!]!) {
  fileCreate(files: $files) { files { id fileStatus } userErrors { field message } }
}`;
const LINK = `#graphql
query LogoLink($id: ID!) { node(id: $id) { ... on MediaImage { fileStatus image { url } } } }`;

/** Checks the file the browser wants to upload: { filename, mimeType, size }. Returns { value } or { error, message }. */
export function readLogoStage(body) {
  const filename = typeof body?.filename === "string" ? body.filename.trim().slice(0, 120) : "";
  const mimeType = typeof body?.mimeType === "string" ? body.mimeType : "";
  const size = Number(body?.size);
  if (!filename || /[\\/]/.test(filename)) return { error: "bad_request", message: "Choose an image file." };
  if (!LOGO_TYPES.includes(mimeType)) return { error: "bad_request", message: "The logo must be a PNG, JPG, WEBP or GIF image." };
  if (!Number.isFinite(size) || size <= 0 || size > LOGO_MAX_BYTES) return { error: "bad_request", message: "The logo must be smaller than 2 MB." };
  return { value: { filename, mimeType, size } };
}

/** Where the browser uploads the logo to. */
export async function stageLogo(graphql, { filename, mimeType, size }) {
  const out = (await run(graphql, STAGE, { input: [{ filename, mimeType, resource: "IMAGE", httpMethod: "POST", fileSize: String(size) }] })).stagedUploadsCreate;
  if (out.userErrors.length || !out.stagedTargets?.[0]) return { ok: false, message: out.userErrors.map((e) => e.message).join("; ") || "Shopify would not take the file." };
  return { ok: true, target: out.stagedTargets[0] };
}

/**
 * Makes the staged upload a Shopify file, waits (up to about 8 seconds) for its public link and saves it as the logo of site `code`.
 * Returns { ok: true, url } or { ok: false, error, message }.
 */
export async function saveLogo(db, graphql, shop, { code, resourceUrl, filename }, { sleep = (ms) => new Promise((r) => setTimeout(r, ms)), tries = 10 } = {}) {
  if (!STAGED.test(String(resourceUrl ?? ""))) return { ok: false, error: "bad_request", message: "That upload is not valid. Choose the file again." };
  const made = (await run(graphql, CREATE, { files: [{ originalSource: resourceUrl, contentType: "IMAGE", filename, alt: `Logo ${code}`.slice(0, 500) }] })).fileCreate;
  if (made.userErrors.length || !made.files?.[0]) return { ok: false, error: "shopify", message: made.userErrors.map((e) => e.message).join("; ") || "Shopify did not accept the file." };
  let url = null;
  for (let i = 0; i < tries && !url; i += 1) {
    if (i > 0) await sleep(800);
    const node = (await run(graphql, LINK, { id: made.files[0].id })).node;
    if (node?.fileStatus === "FAILED") return { ok: false, error: "shopify", message: "Shopify could not process that image." };
    url = node?.image?.url ?? null;
  }
  if (!url) return { ok: false, error: "pending", message: "Shopify is still processing the image. Try again in a minute." };
  const saved = await setBrandEmail(db, shop, { code, field: "logoUrl", address: url });
  return saved.ok ? { ok: true, url } : { ok: false, error: saved.error, message: saved.message };
}
