// Replying to a ticket from the app: the answer is sent from the ticket's own Gmail mailbox (the connected one), in the same Gmail thread, with the
// team's signature (the "Customer Service Team" block the staff use in Gmail) under "Kind regards, <first name>". The sent message is kept on the ticket.
// Safety, like every other email here: nothing is sent unless mail is on; in test mode only to the allow-list.
import { esc } from "../orders/documents.js";
import { DEFAULT_SITE_CODE } from "../email/seed/sites.js";
import { decrypt, tokenCall } from "./gmail.server.js";

const MAX_REPLY = 20000;
const firstName = (name) => String(name ?? "").trim().split(/\s+/)[0] || "Customer Service";

// The common part of the signature is the same for everyone, as the team uses it in Gmail: staff only add their first name before it.
// The pictures under the contact lines (social icons, award badges) need public image addresses: put them in SIGNATURE_IMAGES.
export const SIGNATURE_IMAGES = { social: [], badges: [] }; // each: { src, href?, alt, width, height }
const PHONE = "01162963800";
const WEB = "www.choicefurnituresuperstore.co.uk";
const ADDRESS = "Grosvenor Works, Grosvenor Street, Leicester, LE1 3LR, United Kingdom";
// The team name in the signature follows the mailbox the reply goes out from.
const TEAMS = { customerservice: "Customer Service Team", deliveries: "Delivery Team", hello: "Sales Team", accounts: "Accounts Department" };
export const teamName = (address) => TEAMS[String(address ?? "").split("@")[0].toLowerCase()] ?? "Customer Service Team";
const HOURS = "Monday to Saturday: 10 am to 6 pm  |  Sundays : Closed  | Bank Holidays : 10 am to 4 pm";
const DISCLAIMER = "The information transmitted by this email is intended only for the person or entity to which it is addressed. This email may contain proprietary, business-confidential, and/or privileged material. If you are not the intended recipient of this message, be aware that any use, review, retransmission, distribution, reproduction or any action taken in reliance upon this message is strictly prohibited. If you received this in error, please contact the sender and delete the material from all computers.";
const pics = (list) => list.map((i) => { const img = `<img src="${esc(i.src)}" alt="${esc(i.alt ?? "")}" width="${i.width ?? ""}" height="${i.height ?? ""}" style="border:0;margin-right:4px">`; return i.href ? `<a href="${esc(i.href)}">${img}</a>` : img; }).join("");

/** "Kind regards, <first name>" and the common team block, as HTML and text. site = the EmailSite row (for the logo) or null. */
export function signature({ staffName, site, mailbox }) {
  const team = teamName(mailbox);
  const EMAIL = String(mailbox || "customerservice@cfsonline.co.uk").toLowerCase();
  const L = (k) => `<b style="color:#2a6ebb">${k}:</b>`;
  const html = `<div style="font-family:Arial,sans-serif;font-size:13px;color:#222">
<p>Kind regards,<br>${esc(firstName(staffName))}</p>
<p style="margin:0">--</p>
${site?.logoUrl ? `<p style="margin:6px 0"><img src="${esc(site.logoUrl)}" alt="Choice Furniture Superstore" height="80"></p>` : ""}
<p style="margin:0"><b style="color:#2a6ebb;font-size:14px">${esc(team)}</b><br>Choice Furniture Superstore<br>-----------------------------------------------------<br>
${L("P")} <a href="tel:${PHONE}">${PHONE}</a><br>${L("W")} <a href="https://${WEB}">${WEB}</a><br>${L("E")} <a href="mailto:${EMAIL}">${EMAIL}</a><br>${L("A")} ${ADDRESS}.</p>
${SIGNATURE_IMAGES.social.length ? `<p style="margin:6px 0">${pics(SIGNATURE_IMAGES.social)}</p>` : ""}${SIGNATURE_IMAGES.badges.length ? `<p style="margin:10px 0">${pics(SIGNATURE_IMAGES.badges)}</p>` : ""}
<p style="color:#666;font-size:14px">${esc(HOURS).replace(/  /g, " &nbsp;")}</p>
<p style="font-size:10px;color:#222"><b>Legal Disclaimer:</b><br>${esc(DISCLAIMER)}</p></div>`;
  const text = `Kind regards,\n${firstName(staffName)}\n\n--\n${team}\nChoice Furniture Superstore\n-----------------------------------------------------\nP: ${PHONE}\nW: ${WEB}\nE: ${EMAIL}\nA: ${ADDRESS}.\n\n${HOURS}\n\nLegal Disclaimer:\n${DISCLAIMER}`;
  return { html, text };
}

const b64 = (s) => Buffer.from(s, "utf8").toString("base64");
const wrap = (s) => s.replace(/(.{76})/g, "$1\r\n");
const head = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);

/** The raw email (RFC 2822, base64url) Gmail's send call takes. */
export function buildRaw({ from, fromName, to, subject, text, html }) {
  const boundary = `cfs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const lines = [
    `From: ${head(fromName)} <${from}>`, `To: ${to}`, `Subject: ${head(subject)}`, "MIME-Version: 1.0", `Content-Type: multipart/alternative; boundary="${boundary}"`, "",
    `--${boundary}`, 'Content-Type: text/plain; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", wrap(b64(text)),
    `--${boundary}`, 'Content-Type: text/html; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", wrap(b64(html)),
    `--${boundary}--`, "",
  ];
  return Buffer.from(lines.join("\r\n"), "utf8").toString("base64url");
}

const htmlBody = (text) => `<div style="font-family:Arial,sans-serif;font-size:14px;color:#222">${esc(text).replace(/\r?\n/g, "<br>")}</div>`;
const rePrefix = (s) => (/^re:/i.test(s) ? s : `Re: ${s}`);
const GMAIL_THREAD = /^[0-9a-f]{10,}$/i;

/**
 * Sends `text` as the answer to a ticket. Returns { ok: true, messageId } or { ok: false, error, message? }.
 * Errors: no_ticket, bad_request, email_off, test_mode, not_connected, gmail.
 */
export async function sendReply(db, cfg, mailConfig, { shop, ticketId, text, actor, fetchFn = fetch, now = new Date() }) {
  const body = String(text ?? "").trim().slice(0, MAX_REPLY);
  if (!body) return { ok: false, error: "bad_request" };
  const ticket = await db.supportTicket.findFirst({ where: { shop, id: ticketId } });
  if (!ticket || ticket.mergedIntoId) return { ok: false, error: "no_ticket" };
  const to = String(ticket.customerEmail ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return { ok: false, error: "bad_request" };
  // The same safety rules as every other email: off, or test mode with an allow-list, means no real customer mail.
  if (!mailConfig?.enabled || mailConfig.mode === "log") return { ok: false, error: "email_off" };
  if (mailConfig.mode === "test" && !mailConfig.allowlist.includes(to)) return { ok: false, error: "test_mode", message: `Email is in test mode: only ${mailConfig.allowlist.join(", ")} can be written to.` };
  const mailbox = await db.supportMailbox.findFirst({ where: { shop, id: ticket.mailboxId } });
  const auth = mailbox ? await db.supportMailboxAuth.findFirst({ where: { mailboxId: mailbox.id } }) : null;
  if (!mailbox || !auth || mailbox.connection !== "gmail") return { ok: false, error: "not_connected" };
  const site = await db.emailSite.findFirst({ where: { shop, code: DEFAULT_SITE_CODE } });
  const sig = signature({ staffName: actor?.name, site, mailbox: mailbox.address });
  const raw = buildRaw({
    from: mailbox.address, fromName: mailbox.name || "Customer Service", to, subject: rePrefix(String(ticket.subject ?? "")),
    text: `${body}\n\n${sig.text}`, html: `${htmlBody(body)}${sig.html}`,
  });
  let token;
  try { token = await tokenCall(cfg, { refresh_token: decrypt(auth.refreshTokenEnc, cfg.key), grant_type: "refresh_token" }, fetchFn); } catch (e) { return { ok: false, error: "gmail", message: e.message }; }
  if (!token.ok) return { ok: false, error: "gmail", message: token.message ?? token.error };
  let sent;
  try {
    const res = await fetchFn("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST", headers: { authorization: `Bearer ${token.body.access_token}`, "content-type": "application/json" },
      body: JSON.stringify({ raw, ...(GMAIL_THREAD.test(String(ticket.threadKey ?? "")) ? { threadId: ticket.threadKey } : {}) }),
    });
    sent = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: "gmail", message: `Gmail answered ${res.status}${sent?.error?.message ? `: ${String(sent.error.message).replace(/https?:\/\/\S+/g, "").slice(0, 200)}` : ""}` };
  } catch (e) { return { ok: false, error: "gmail", message: e.message }; }
  await db.supportMessage.create({ data: { shop, ticketId, externalId: sent.id ?? null, direction: "out", fromAddr: mailbox.address, toAddr: to, authorName: actor?.name ?? null, bodyText: body, sentAt: now } });
  await db.supportTicket.update({ where: { id: ticketId }, data: { status: ticket.status === "closed" ? "closed" : "pending", lastMessageAt: now, lastStaffAt: now, resolvedAt: null, ...(ticket.ownerId ? {} : { ownerId: actor?.id ?? null, ownerName: actor?.name ?? null, assignedBy: "manual" }) } });
  await db.supportEvent.create({ data: { shop, ticketId, actorName: actor?.name ?? "Staff", kind: "reply", detail: `replied to ${to}` } });
  return { ok: true, messageId: sent.id ?? null };
}
