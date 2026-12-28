// The signature at the end of every reply sent from the app. Staff edit it on Support settings: the shop's details (company, phone, web address,
// address, opening hours, legal disclaimer, social icons and badges) are one saved record, the team name is on each mailbox. The values below are only
// what a shop starts with before anyone has saved its own.
const clip = (v, n) => String(v ?? "").slice(0, n);

export const SIGNATURE_STARTING = {
  company: "Choice Furniture Superstore",
  phone: "01162963800",
  web: "www.choicefurnituresuperstore.co.uk",
  address: "Grosvenor Works, Grosvenor Street, Leicester, LE1 3LR, United Kingdom",
  hours: "Monday to Saturday: 10 am to 6 pm  |  Sundays : Closed  | Bank Holidays : 10 am to 4 pm",
  disclaimer: "The information transmitted by this email is intended only for the person or entity to which it is addressed. This email may contain proprietary, business-confidential, and/or privileged material. If you are not the intended recipient of this message, be aware that any use, review, retransmission, distribution, reproduction or any action taken in reliance upon this message is strictly prohibited. If you received this in error, please contact the sender and delete the material from all computers.",
  social: [],
  badges: [],
};
export const MAX_PICTURES = 12;

const picture = (p) => {
  const src = clip(p?.src, 500).trim();
  if (!/^https:\/\/[^\s"'<>]+$/.test(src)) return null;
  const href = clip(p?.href, 500).trim();
  const size = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 8 && n <= 600 ? n : null; };
  return { src, href: /^https?:\/\/[^\s"'<>]+$/.test(href) ? href : "", alt: clip(p?.alt, 120).trim(), width: size(p?.width), height: size(p?.height) };
};
const pictures = (list) => (Array.isArray(list) ? list.map(picture).filter(Boolean).slice(0, MAX_PICTURES) : []);

/** The saved signature details with the starting values filling any gap. */
export function readSignature(value) {
  const v = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const text = (k, n) => (typeof v[k] === "string" && v[k].trim() ? clip(v[k], n).trim() : SIGNATURE_STARTING[k]);
  return {
    company: text("company", 120), phone: text("phone", 40), web: text("web", 200), address: text("address", 300), hours: text("hours", 300), disclaimer: text("disclaimer", 3000),
    social: pictures(v.social), badges: pictures(v.badges),
  };
}

/** Saves the shop's signature details. Returns { ok: true } or { ok: false, error }. A picture without a https:// address is not accepted. */
export async function saveSignature(db, shop, body, actor) {
  if (!body || typeof body !== "object") return { ok: false, error: "bad_request" };
  for (const key of ["social", "badges"]) {
    const given = Array.isArray(body[key]) ? body[key].filter((p) => String(p?.src ?? "").trim()) : [];
    if (given.length > MAX_PICTURES || given.length !== pictures(given).length) return { ok: false, error: "bad_picture" };
  }
  const clean = readSignature(body);
  const who = { updatedById: actor?.id ?? null, updatedByName: actor?.name ?? null };
  await db.shopSetting.upsert({ where: { shop }, create: { shop, replySignature: clean, ...who }, update: { replySignature: clean, ...who } });
  return { ok: true };
}

export const loadSignature = async (db, shop) => readSignature(typeof db.shopSetting?.findFirst === "function" ? (await db.shopSetting.findFirst({ where: { shop }, select: { replySignature: true } }))?.replySignature : null);
