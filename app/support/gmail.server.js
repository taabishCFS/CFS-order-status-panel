// Reads the support mailboxes from Gmail (one Google sign-in per mailbox) and puts the mail into the ticket system.
// The refresh token is stored encrypted with MAIL_TOKEN_KEY (64 hex characters); nothing else about the Google account is kept.
import { createHmac, timingSafeEqual } from "node:crypto";
import { decrypt, encrypt } from "./crypto.server.js";
import { toIngest } from "./gmail-parse.js";
import { ingestMessage } from "./tickets.server.js";
import { claimGmailMessage, stockMailContext } from "../stock/stock-mail.server.js";
import { senderTerms, sendersOf, splitPrefixes } from "../stock/stock-mail-rules.js";

export const SCOPES = ["openid", "email", "https://www.googleapis.com/auth/gmail.readonly", "https://www.googleapis.com/auth/gmail.send"];
const OVERLAP_MS = 10 * 60 * 1000;
const MAX_PAGES = 5;

export const gmailConfig = (env = process.env) => {
  const key = String(env.MAIL_TOKEN_KEY ?? "");
  const appUrl = String(env.SHOPIFY_APP_URL ?? "").replace(/\/$/, "");
  const ok = env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && /^[0-9a-f]{64}$/i.test(key) && appUrl && env.SHOPIFY_API_SECRET;
  return { ok: Boolean(ok), clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET, key, appUrl, signKey: env.SHOPIFY_API_SECRET, redirectUri: `${appUrl}/api/gmail/callback` };
};

export { encrypt, decrypt } from "./crypto.server.js";

const sign = (body, key) => createHmac("sha256", key).update(body).digest("base64url");
/** A signed, short-lived value carried through Google's sign-in so the callback knows which mailbox it is for. */
export function makeState(payload, key, now = Date.now()) {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: now + 10 * 60 * 1000 })).toString("base64url");
  return `${body}.${sign(body, key)}`;
}
export function readState(state, key, now = Date.now()) {
  const [body, mac] = String(state ?? "").split(".");
  if (!body || !mac) return null;
  const a = Buffer.from(mac); const b = Buffer.from(sign(body, key));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try { const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8")); return p.exp > now ? p : null; } catch { return null; }
}

export function authUrl(cfg, mailbox, state) {
  const q = new URLSearchParams({ client_id: cfg.clientId, redirect_uri: cfg.redirectUri, response_type: "code", scope: SCOPES.join(" "), access_type: "offline", prompt: "consent", login_hint: mailbox.address, state });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

export const tokenCall = async (cfg, params, fetchFn) => {
  const res = await fetchFn("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, ...params }) });
  const body = await res.json().catch(() => ({}));
  return res.ok ? { ok: true, body } : { ok: false, error: body.error ?? `status ${res.status}`, message: body.error_description };
};

/** Finishes the sign-in: swaps the code for a refresh token, checks the Google account IS the mailbox, and stores the token encrypted. */
export async function completeConnect(db, cfg, { code, state }, { fetchFn = fetch, now = new Date() } = {}) {
  const st = readState(state, cfg.signKey, now.getTime());
  if (!st) return { ok: false, error: "bad_state" };
  const mailbox = await db.supportMailbox.findFirst({ where: { id: st.mailboxId, shop: st.shop } });
  if (!mailbox) return { ok: false, error: "no_mailbox" };
  const t = await tokenCall(cfg, { code, grant_type: "authorization_code", redirect_uri: cfg.redirectUri }, fetchFn);
  if (!t.ok) return { ok: false, error: "google", message: t.message ?? t.error };
  if (!t.body.refresh_token) return { ok: false, error: "no_refresh_token" };
  const who = await (await fetchFn("https://openidconnect.googleapis.com/v1/userinfo", { headers: { authorization: `Bearer ${t.body.access_token}` } })).json().catch(() => ({}));
  if (String(who.email ?? "").toLowerCase() !== mailbox.address.toLowerCase()) return { ok: false, error: "wrong_account", message: `You signed in as ${who.email ?? "another account"}, but this mailbox is ${mailbox.address}.` };
  const enc = encrypt(t.body.refresh_token, cfg.key);
  await db.supportMailboxAuth.upsert({ where: { mailboxId: mailbox.id }, create: { mailboxId: mailbox.id, shop: mailbox.shop, refreshTokenEnc: enc, connectedByName: st.by ?? null, lastError: null }, update: { refreshTokenEnc: enc, connectedByName: st.by ?? null, connectedAt: now, lastError: null } });
  // Only mail that arrives from now on is read.
  await db.supportMailbox.update({ where: { id: mailbox.id }, data: { connection: "gmail", lastPolledAt: now } });
  return { ok: true, address: mailbox.address };
}

export async function disconnect(db, mailboxId) {
  await db.supportMailboxAuth.deleteMany({ where: { mailboxId } });
  await db.supportMailbox.update({ where: { id: mailboxId }, data: { connection: "none" } });
  return { ok: true };
}

const api = async (token, path, fetchFn) => {
  const res = await fetchFn(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`, { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) {
    const why = (await res.json().catch(() => ({})))?.error;
    const reason = why?.message ? `${why.message}`.replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim().slice(0, 220) : "";
    throw new Error(`Gmail answered ${res.status}${reason ? `: ${reason}` : ""}${why?.status === "PERMISSION_DENIED" && /not been used|disabled/i.test(why?.message ?? "") ? " (turn on the Gmail API in the Google Cloud project)" : ""}`);
  }
  return res.json();
};

/**
 * Reads the new mail of one connected mailbox and files it. Returns { ok: true, read, created, skipped } or { ok: false, error }.
 * Mail already taken in is ignored (same Gmail message id), so the overlap with the last run is safe.
 */
export async function pollMailbox(db, cfg, mailbox, { fetchFn = fetch, now = new Date() } = {}) {
  const auth = await db.supportMailboxAuth.findFirst({ where: { mailboxId: mailbox.id } });
  if (!auth) return { ok: false, error: "not_connected" };
  const fail = async (error, message) => {
    await db.supportMailboxAuth.update({ where: { mailboxId: mailbox.id }, data: { lastError: String(message ?? error).slice(0, 300) } });
    if (error === "invalid_grant") await db.supportMailbox.update({ where: { id: mailbox.id }, data: { connection: "gmail_error" } });
    return { ok: false, error, message };
  };
  let token;
  try { token = await tokenCall(cfg, { refresh_token: decrypt(auth.refreshTokenEnc, cfg.key), grant_type: "refresh_token" }, fetchFn); } catch (e) { return fail("token", e.message); }
  if (!token.ok) return fail(token.error, token.message);
  const since = Math.floor(((mailbox.lastPolledAt ? new Date(mailbox.lastPolledAt).getTime() : now.getTime()) - OVERLAP_MS) / 1000);
  const result = { ok: true, read: 0, created: 0, skipped: 0, stockFiles: 0 };
  // While stock mail is on, a mail from a known supplier with a stock list attached is kept for the Stock mail page instead of becoming a ticket.
  let stock = null;
  try { stock = await stockMailContext(db, mailbox.shop); } catch { stock = null; }
  try {
    const ids = [];
    let page = null;
    for (let i = 0; i < MAX_PAGES; i += 1) {
      const q = new URLSearchParams({ q: `after:${since} -in:spam -in:trash -category:promotions -category:social -category:forums`, maxResults: "100", ...(page ? { pageToken: page } : {}) });
      const list = await api(token.body.access_token, `messages?${q}`, fetchFn);
      ids.push(...(list.messages ?? []).map((m) => m.id));
      page = list.nextPageToken;
      if (!page) break;
    }
    // Fetch the messages 10 at a time (the slow part), then file them one by one, oldest first, so a thread's first mail makes the ticket.
    const order = ids.reverse();
    const full = [];
    for (let i = 0; i < order.length; i += 10) full.push(...(await Promise.all(order.slice(i, i + 10).map((id) => api(token.body.access_token, `messages/${id}?format=full`, fetchFn)))));
    for (const msg of full) {
      const input = toIngest(msg, mailbox);
      result.read += 1;
      if (stock && input.direction === "in") {
        const claimed = await claimGmailMessage(db, mailbox.shop, msg, stock, async (attachmentId) => {
          const a = await api(token.body.access_token, `messages/${msg.id}/attachments/${attachmentId}`, fetchFn);
          return Buffer.from(String(a.data ?? "").replace(/-/g, "+").replace(/_/g, "/"), "base64");
        }, { mailbox: mailbox.address, now }).catch((e) => { console.error("Stock mail from Gmail failed", e?.message ?? e); return { handled: false }; });
        if (claimed.handled) { result.stockFiles += claimed.stored ?? 0; continue; }
      }
      if (input.skip) { result.skipped += 1; continue; }
      const r = await ingestMessage(db, mailbox.shop, input);
      if (r.ok && r.created) result.created += 1;
      else if (!r.ok || r.skipped || r.duplicate) result.skipped += 1;
    }
  } catch (e) { return fail("gmail", e.message); }
  await db.supportMailbox.update({ where: { id: mailbox.id }, data: { lastPolledAt: now } });
  await db.supportMailboxAuth.update({ where: { mailboxId: mailbox.id }, data: { lastError: null } });
  return result;
}

/** Reads every connected, active mailbox of the shop. */
export async function pollShop(db, cfg, shop, opts = {}) {
  const boxes = await db.supportMailbox.findMany({ where: { shop, connection: "gmail", active: true } });
  return Promise.all(boxes.map(async (m) => ({ address: m.address, ...(await pollMailbox(db, cfg, m, opts)) })));
}

const BACKFILL_MAX = 150; // messages per mailbox per press
const TERM_CHUNK = 15; // sender terms per Gmail search

/**
 * Goes back through the connected mailboxes for stock lists that arrived before stock mail was switched on: every supplier sender's mail with an
 * attachment in the last `days` days. Each is kept once (the same message is never stored twice). Mail that already became a ticket stays a ticket.
 * Returns { ok, mailboxes: [{ address, found, stored, duplicate, more } | { address, error }] }.
 */
export async function backfillStockMail(db, cfg, shop, { days = 30, fetchFn = fetch, now = new Date(), onProgress = () => {} } = {}) {
  const ctx = await stockMailContext(db, shop);
  if (!ctx) return { ok: false, error: "switched_off", message: "Stock mail is off. Switch it on and save first." };
  const terms = [...new Set(ctx.suppliers.flatMap((s) => senderTerms(sendersOf(s))))];
  const since = Math.floor((now.getTime() - Math.min(Math.max(Number(days) || 30, 1), 120) * 86400000) / 1000);
  const boxes = await db.supportMailbox.findMany({ where: { shop, connection: "gmail", active: true } });
  const mailboxes = [];
  // Mail already kept is not fetched again, so pressing the button twice is quick.
  const kept = new Set((await db.stockMailFile.findMany({ where: { shop }, select: { messageId: true } })).map((f) => f.messageId));
  let processed = 0;
  let total = 0;
  for (const box of boxes) {
    try {
      const auth = await db.supportMailboxAuth.findFirst({ where: { mailboxId: box.id } });
      if (!auth) { mailboxes.push({ address: box.address, error: "Not connected" }); continue; }
      const token = await tokenCall(cfg, { refresh_token: decrypt(auth.refreshTokenEnc, cfg.key), grant_type: "refresh_token" }, fetchFn);
      if (!token.ok) { mailboxes.push({ address: box.address, error: token.message ?? token.error }); continue; }
      const access = token.body.access_token;
      const ids = new Set();
      // First the known suppliers' senders, then mail with a stock word in its subject or file name (whoever sends it).
      const queries = [];
      for (let i = 0; i < terms.length; i += TERM_CHUNK) queries.push(`from:(${terms.slice(i, i + TERM_CHUNK).join(" OR ")}) has:attachment after:${since} -in:trash -in:spam`);
      const word = (w) => { const t = String(w).replace(/["()]/g, " ").trim(); return t.includes(" ") ? `"${t}"` : t; };
      const wordTerms = ctx.words.flatMap((w) => [`subject:${word(w)}`, `filename:${word(w)}`]);
      for (const s of ctx.suppliers) for (const p of splitPrefixes(s.stockFiles)) wordTerms.push(`filename:"${p.replace(/["()]/g, " ")}"`);
      if (wordTerms.length) queries.push(`has:attachment (filename:csv OR filename:xlsx OR filename:xls OR filename:pdf) (${wordTerms.join(" OR ")}) after:${since} -in:trash -in:spam`);
      for (const q of queries) {
        if (ids.size >= BACKFILL_MAX) break;
        let page = null;
        for (let p = 0; p < MAX_PAGES && ids.size < BACKFILL_MAX; p += 1) {
          const list = await api(access, `messages?${new URLSearchParams({ q, maxResults: "100", ...(page ? { pageToken: page } : {}) })}`, fetchFn);
          for (const m of list.messages ?? []) ids.add(m.id);
          page = list.nextPageToken;
          if (!page) break;
        }
      }
      const all = [...ids].slice(0, BACKFILL_MAX);
      const order = all.filter((id) => !kept.has(id));
      total += order.length;
      onProgress({ processed, total });
      const out = { address: box.address, found: all.length, stored: 0, duplicate: all.length - order.length, noFile: 0, noMatch: 0, more: ids.size > BACKFILL_MAX };
      for (let i = 0; i < order.length; i += 5) {
        const batch = await Promise.all(order.slice(i, i + 5).map((id) => api(access, `messages/${id}?format=full`, fetchFn)));
        for (const msg of batch) {
          processed += 1;
          if ((msg.labelIds ?? []).includes("SENT") || (msg.labelIds ?? []).includes("DRAFT")) continue;
          const got = await claimGmailMessage(db, shop, msg, ctx, async (attachmentId) => {
            const a = await api(access, `messages/${msg.id}/attachments/${attachmentId}`, fetchFn);
            return Buffer.from(String(a.data ?? "").replace(/-/g, "+").replace(/_/g, "/"), "base64");
          }, { mailbox: box.address, now });
          out.stored += got.stored ?? 0;
          out.duplicate += got.duplicate ?? 0;
          if (got.reason === "no_file") out.noFile += 1;
          if (got.reason === "no_match") out.noMatch += 1;
        }
        onProgress({ processed, total });
      }
      mailboxes.push(out);
    } catch (e) {
      mailboxes.push({ address: box.address, error: String(e?.message ?? e).slice(0, 240) });
    }
  }
  return { ok: true, mailboxes };
}

