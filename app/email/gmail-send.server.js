// Sends the app's own emails (order status, delivery, balance reminders, invoices, supplier emails) through the connected support mailboxes,
// using the same Google sign-in that reads the tickets. Which mailbox sends: the one whose address is the email's reply-to address
// (delivery emails reply to the deliveries address, accounts emails to the accounts address, the rest to customer service), else the
// From address, else the customer service mailbox. Gmail always shows the mailbox's own address as the sender.
import { decrypt, gmailConfig, tokenCall } from "../support/gmail.server.js";

const SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
const MAX_ATTACHMENT_BYTES = 18 * 1024 * 1024; // Gmail takes 25 MB in all, and base64 adds a third
const TOKEN_MARGIN_MS = 5 * 60_000;

const b64 = (s) => Buffer.from(s, "utf8").toString("base64");
const wrap = (s) => s.replace(/(.{76})/g, "$1\r\n");
const head = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);
const quoted = (s) => String(s).replace(/["\r\n\\]/g, "");
const addrOf = (s) => { const t = String(s ?? "").replace(/^.*<([^>]+)>\s*$/, "$1").trim().toLowerCase(); return t.includes("@") ? t : ""; };
const nameOf = (s) => (/<[^>]*>\s*$/.test(String(s ?? "")) ? String(s).replace(/<[^>]*>\s*$/, "") : String(s ?? "")).replace(/^["\s]+|["\s]+$/g, "");
const toText = (html) => String(html).replace(/<(style|script)[\s\S]*?<\/\1>/gi, "").replace(/<br\s*\/?>|<\/(p|div|tr|h\d|li)>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\n{3,}/g, "\n\n").trim();

/** The raw email (base64url) Gmail's send call takes. attachments: [{ filename, type, data: Buffer }]. */
export function buildMime({ from, fromName, to, replyTo, subject, html, attachments = [] }) {
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const alt = `alt-${id}`;
  const mixed = `mix-${id}`;
  const body = [
    `--${alt}`, 'Content-Type: text/plain; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", wrap(b64(toText(html))),
    `--${alt}`, 'Content-Type: text/html; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", wrap(b64(html)),
    `--${alt}--`,
  ];
  const lines = [
    `From: ${fromName ? `${head(fromName)} ` : ""}<${from}>`, `To: ${to}`, ...(replyTo ? [`Reply-To: ${replyTo}`] : []), `Subject: ${head(subject)}`, "MIME-Version: 1.0",
  ];
  if (!attachments.length) {
    lines.push(`Content-Type: multipart/alternative; boundary="${alt}"`, "", ...body, "");
  } else {
    lines.push(`Content-Type: multipart/mixed; boundary="${mixed}"`, "", `--${mixed}`, `Content-Type: multipart/alternative; boundary="${alt}"`, "", ...body);
    for (const a of attachments) {
      lines.push(`--${mixed}`, `Content-Type: ${a.type || "application/octet-stream"}; name="${quoted(a.filename)}"`, "Content-Transfer-Encoding: base64", `Content-Disposition: attachment; filename="${quoted(a.filename)}"`, "", wrap(a.data.toString("base64")));
    }
    lines.push(`--${mixed}--`, "");
  }
  return Buffer.from(lines.join("\r\n"), "utf8").toString("base64url");
}

/** The mailbox that sends this email, from the connected ones: reply-to address, else From address, else customer service (the "support" queue), else the first. */
export function pickMailbox(boxes, message) {
  for (const want of [addrOf(message.replyTo), addrOf(message.from)].filter(Boolean)) {
    const hit = boxes.find((b) => b.address.toLowerCase() === want);
    if (hit) return hit;
  }
  return boxes.find((b) => b.queue === "support") ?? boxes[0] ?? null;
}

async function loadBoxes(db, shop) {
  const hub = typeof db.store?.findFirst === "function" ? (await db.store.findFirst({ where: { isHub: true }, select: { shop: true } }))?.shop : null;
  const boxes = await db.supportMailbox.findMany({ where: { shop: { in: [...new Set([shop, hub].filter(Boolean))] }, connection: "gmail", active: true }, orderBy: { createdAt: "asc" } });
  if (!boxes.length) return [];
  const auths = await db.supportMailboxAuth.findMany({ where: { mailboxId: { in: boxes.map((b) => b.id) } } });
  const byId = new Map(auths.map((a) => [a.mailboxId, a]));
  return boxes.filter((b) => byId.has(b.id)).map((b) => ({ ...b, auth: byId.get(b.id) }));
}

const tokens = new Map(); // mailbox id -> { token, expires }

async function accessToken(cfg, box, fetchImpl) {
  const hit = tokens.get(box.id);
  if (hit && hit.expires - TOKEN_MARGIN_MS > Date.now()) return { ok: true, token: hit.token };
  let r;
  try { r = await tokenCall(cfg, { refresh_token: decrypt(box.auth.refreshTokenEnc, cfg.key), grant_type: "refresh_token" }, fetchImpl); } catch (e) { return { ok: false, error: `Google sign-in could not be read: ${e.message}`, retryable: false }; }
  if (!r.ok) return { ok: false, error: `Google refused the mailbox sign-in for ${box.address} (${r.message ?? r.error}). Connect the mailbox again on Support settings.`, retryable: r.error === "temporarily_unavailable" };
  tokens.set(box.id, { token: r.body.access_token, expires: Date.now() + Number(r.body.expires_in ?? 3600) * 1000 });
  return { ok: true, token: r.body.access_token };
}

async function loadAttachments(list, fetchImpl) {
  const out = [];
  let total = 0;
  for (const a of list ?? []) {
    const res = await fetchImpl(a.url);
    if (!res.ok) throw Object.assign(new Error(`Attachment ${a.filename} could not be fetched (status ${res.status})`), { retryable: res.status >= 500 || res.status === 429 });
    const data = Buffer.from(await res.arrayBuffer());
    total += data.length;
    if (total > MAX_ATTACHMENT_BYTES) throw Object.assign(new Error("The attachments are too big for one email (18 MB at most)"), { retryable: false });
    out.push({ filename: a.filename, type: res.headers?.get?.("content-type")?.split(";")[0], data });
  }
  return out;
}

/** The provider the queue worker uses: send(message) -> { ok, id } | { ok: false, error, retryable }. message.shop says whose mailboxes. */
export function gmailProvider({ db, env = process.env, fetchImpl = fetch }) {
  return {
    name: "gmail",
    async send(message) {
      const cfg = gmailConfig(env);
      if (!cfg.ok) return { ok: false, error: "Google sign-in is not set up on the server", retryable: false };
      const to = (Array.isArray(message.to) ? message.to : [message.to]).join(", ");
      let boxes;
      try { boxes = await loadBoxes(db, message.shop); } catch (e) { return { ok: false, error: `Mailboxes could not be read: ${e.message}`, retryable: true }; }
      const box = pickMailbox(boxes, message);
      if (!box) return { ok: false, error: "No connected mailbox to send from. Connect a mailbox on Support settings.", retryable: false };
      const auth = await accessToken(cfg, box, fetchImpl);
      if (!auth.ok) return auth;
      let raw;
      try {
        const replyTo = message.replyTo && addrOf(message.replyTo) !== box.address.toLowerCase() ? message.replyTo : null;
        raw = buildMime({ from: box.address, fromName: nameOf(message.from) || box.name, to, replyTo, subject: message.subject, html: message.html, attachments: await loadAttachments(message.attachments, fetchImpl) });
      } catch (e) { return { ok: false, error: e.message, retryable: e.retryable ?? false }; }
      try {
        const res = await fetchImpl(SEND_URL, { method: "POST", headers: { authorization: `Bearer ${auth.token}`, "content-type": "application/json" }, body: JSON.stringify({ raw }) });
        const json = await res.json().catch(() => ({}));
        if (res.ok) return { ok: true, id: String(json.id ?? "") };
        if (res.status === 401) tokens.delete(box.id);
        const why = String(json?.error?.message ?? "").replace(/https?:\/\/\S+/g, "").slice(0, 200);
        return { ok: false, error: `Gmail answered ${res.status}${why ? `: ${why}` : ""} (mailbox ${box.address})`, retryable: res.status === 401 || res.status === 429 || res.status >= 500 };
      } catch (e) { return { ok: false, error: `Gmail request failed: ${e?.message ?? e}`, retryable: true }; }
    },
  };
}
