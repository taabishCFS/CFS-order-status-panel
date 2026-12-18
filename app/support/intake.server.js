// The website form entry: the old Help Desk forms (and any other form) post here and each submission becomes a support ticket.
import { timingSafeEqual } from "node:crypto";
import { DEFAULT_MAILBOXES } from "./support-rules.js";
import { ingestMessage } from "./tickets.server.js";

const clip = (v, n) => String(v ?? "").trim().slice(0, n);

/** Does the supplied token match the shared secret? false when no secret is set. */
export function tokenOk(supplied, secret) {
  const a = Buffer.from(String(supplied ?? ""));
  const b = Buffer.from(String(secret ?? ""));
  return b.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}

/**
 * One form submission into a ticket. form = { email, name?, subject?, message, orderNumber?, phone?, mailbox?, submissionId? }. mailbox is an address of ours
 * (default: customer service); submissionId makes a repeated post of the same form land on the same ticket instead of a second one.
 * Returns { ok: true, ticketId, created, duplicate? } or { ok: false, error }.
 */
export async function intakeForm(db, shop, form) {
  const email = clip(form?.email, 200).toLowerCase();
  const message = clip(form?.message, 10000);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, error: "bad_email" };
  if (!message) return { ok: false, error: "bad_request" };
  const address = clip(form?.mailbox, 200).toLowerCase() || DEFAULT_MAILBOXES[0].address;
  const mailbox = await db.supportMailbox.findFirst({ where: { shop, address } });
  if (!mailbox) return { ok: false, error: "no_mailbox" };
  const extra = [form?.orderNumber ? `Order number: ${clip(form.orderNumber, 40)}` : "", form?.phone ? `Phone: ${clip(form.phone, 40)}` : "", "Sent from the website form."].filter(Boolean).join("\n");
  const key = clip(form?.submissionId, 100) || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return ingestMessage(db, shop, {
    mailboxId: mailbox.id, threadKey: `form-${key}`, externalId: `form-${key}`, direction: "in", from: email, fromName: clip(form?.name, 120), to: mailbox.address,
    subject: clip(form?.subject, 300) || "Website enquiry", bodyText: `${message}\n\n${extra}`, ignoreRules: false,
  });
}
