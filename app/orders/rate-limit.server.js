// A small per-process limiter for the public routes (export links, the website form, the Gmail callback, the customer proxy pages).
// Fixed windows kept in memory: a restart resets them, and a second server instance would count on its own, which is fine for a brake
// against guessing and floods (the real protection is still the signed link, token or session each route checks).
const windows = new Map();
const SWEEP_AT = 5000;

/** Counts one hit for `key`. { ok: true } while under `limit` in the window, else { ok: false, retryAfter } in seconds. */
export function hit(key, { limit, windowMs }, now = Date.now()) {
  if (windows.size > SWEEP_AT) for (const [k, w] of windows) if (w.until <= now) windows.delete(k);
  let w = windows.get(key);
  if (!w || w.until <= now) { w = { count: 0, until: now + windowMs }; windows.set(key, w); }
  w.count += 1;
  return w.count <= limit ? { ok: true } : { ok: false, retryAfter: Math.max(1, Math.ceil((w.until - now) / 1000)) };
}

/** The caller's address from the forwarding headers (Render puts the real one first). */
export const callerOf = (request) => (request.headers.get("x-forwarded-for") ?? request.headers.get("x-real-ip") ?? "unknown").split(",")[0].trim().slice(0, 64) || "unknown";

/** A 429 Response when the caller has used up `limit` calls of this `bucket` in the window, else null. `who` defaults to the caller's address. */
export function refuseIfLimited(request, bucket, { limit = 60, windowMs = 60_000, who } = {}) {
  const r = hit(`${bucket}:${who ?? callerOf(request)}`, { limit, windowMs });
  if (r.ok) return null;
  return new Response("Too many requests. Please wait a moment and try again.", { status: 429, headers: { "content-type": "text/plain; charset=utf-8", "retry-after": String(r.retryAfter), "cache-control": "no-store" } });
}

export const clearLimits = () => windows.clear();
