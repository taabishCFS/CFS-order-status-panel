// App-wide numbers kept per shop. Today: the dollar rate used to turn container costs into pounds.
import { DEFAULT_DOLLAR_RATE } from "../orders/container-stock-rules.js";

export const MIN_RATE = 0.1;
export const MAX_RATE = 10;

/** Dollars per pound for this shop (1.3 until someone saves another). */
export async function getDollarRate(db, shop) {
  const row = await db.shopSetting.findUnique({ where: { shop }, select: { dollarRate: true } });
  return row?.dollarRate ?? DEFAULT_DOLLAR_RATE;
}

/** Save the dollar rate. Returns { ok: true, dollarRate } or { ok: false, error: "bad_request", message }. */
export async function setDollarRate(db, shop, input, staff) {
  const text = String(input ?? "").trim();
  const rate = /^\d+(\.\d{1,4})?$/.test(text) ? Number(text) : NaN;
  if (!(rate >= MIN_RATE && rate <= MAX_RATE)) return { ok: false, error: "bad_request", message: `The dollar rate must be a number between ${MIN_RATE} and ${MAX_RATE}, like 1.3.` };
  const who = { updatedById: staff?.id ?? null, updatedByName: staff?.name ?? null };
  await db.shopSetting.upsert({ where: { shop }, create: { shop, dollarRate: rate, ...who }, update: { dollarRate: rate, ...who } });
  return { ok: true, dollarRate: rate };
}
