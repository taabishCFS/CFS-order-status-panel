// Who gets the daily container alert and who is copied on balance reminders: email lists typed on the Settings page (ShopSetting).
// supplierTestTo is the temporary test address for supplier emails (see queueSupplierEmails). Nothing is built into the code: with no address saved, the alert goes to nobody and balance reminders carry no admin copy.
export const NOTIFY_KEYS = ["containerAlertTo", "balanceCopyTo", "supplierTestTo"];
export const MAX_ADDRESSES = 10;
const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

/** "a@x.com, b@x.com" -> { list } (trimmed, no repeats), or { error, message }. An empty text is an empty list. */
export function parseEmailList(text) {
  const parts = String(text ?? "").split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);
  const bad = parts.find((p) => p.length > 200 || !EMAIL.test(p));
  if (bad) return { error: "bad_request", message: `"${bad.slice(0, 60)}" does not look like an email address.` };
  const list = [...new Set(parts.map((p) => p.toLowerCase()))];
  if (list.length > MAX_ADDRESSES) return { error: "bad_request", message: `Give at most ${MAX_ADDRESSES} addresses.` };
  return { list };
}

/** { containerAlertTo: string[], balanceCopyTo: string[], supplierTestTo: string[] } as saved. */
export async function getNotifyEmails(db, shop) {
  const row = await db.shopSetting.findUnique({ where: { shop }, select: { containerAlertTo: true, balanceCopyTo: true, supplierTestTo: true } });
  return { containerAlertTo: parseEmailList(row?.containerAlertTo).list ?? [], balanceCopyTo: parseEmailList(row?.balanceCopyTo).list ?? [], supplierTestTo: parseEmailList(row?.supplierTestTo).list ?? [] };
}

/** Saves one list. @returns {Promise<{ok:true,list:string[]}|{ok:false,error:string,message:string}>} */
export async function setNotifyEmails(db, shop, key, text, staff) {
  if (!NOTIFY_KEYS.includes(key)) return { ok: false, error: "bad_request", message: "Unknown setting." };
  const parsed = parseEmailList(text);
  if (parsed.error) return { ok: false, error: parsed.error, message: parsed.message };
  const value = parsed.list.length ? parsed.list.join(", ") : null;
  const who = { updatedById: staff?.id ?? null, updatedByName: staff?.name ?? null };
  await db.shopSetting.upsert({ where: { shop }, create: { shop, [key]: value, ...who }, update: { [key]: value, ...who } });
  return { ok: true, list: parsed.list };
}
