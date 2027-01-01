// Reads the stock mailboxes over IMAP (an app password, for example ffosdata@gmail.com) and keeps the stock-list attachments.
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { fileMail, mailboxPassword, purgeOld, stockMailContext } from "./stock-mail.server.js";
import { matchSupplier } from "./stock-mail-rules.js";

const OVERLAP_MS = 2 * 60 * 60 * 1000; // ask for a little before the last read: a message already kept is skipped (same message id and file name)
const MAX_MESSAGES = 150; // per mailbox per run
const MAX_SOURCE = 30 * 1024 * 1024;

/** The real mail client: new messages of the INBOX since a date, each as { messageId, from, subject, receivedAt, attachments }. */
export async function fetchMail(box, password, since) {
  const client = new ImapFlow({ host: box.host, port: box.port, secure: true, auth: { user: box.address, pass: password }, logger: false });
  const out = [];
  await client.connect();
  try {
    const lock = await client.getMailboxLock("INBOX");
    try {
      const uids = (await client.search({ since }, { uid: true })) || [];
      for (const uid of uids.slice(-MAX_MESSAGES)) {
        const m = await client.fetchOne(uid, { source: true, size: true, internalDate: true }, { uid: true });
        if (!m?.source || (m.size ?? m.source.length) > MAX_SOURCE) continue;
        const parsed = await simpleParser(m.source);
        out.push({
          messageId: parsed.messageId || `${box.address}:${uid}`, from: parsed.from?.value?.[0]?.address ?? "", subject: parsed.subject ?? "",
          receivedAt: parsed.date ?? m.internalDate ?? new Date(),
          attachments: (parsed.attachments ?? []).filter((a) => a.filename && a.content).map((a) => ({ filename: a.filename, content: a.content })),
        });
      }
    } finally { lock.release(); }
  } finally { await client.logout().catch(() => {}); }
  return out;
}

/**
 * Reads every active stock mailbox of the shop once. Does nothing while stock mail is off. `fetcher(box, password, since)` is the mail client
 * (a fake in tests). Returns { ok, mailboxes: [{ address, read, stored, unmatched } | { address, error }] }.
 */
export async function pollStockMail(db, shop, { env = process.env, now = new Date(), fetcher = fetchMail } = {}) {
  const ctx = await stockMailContext(db, shop);
  if (!ctx) return { ok: true, off: true, mailboxes: [] };
  const boxes = await db.stockMailbox.findMany({ where: { shop, active: true } });
  const mailboxes = [];
  for (const box of boxes) {
    const since = new Date((box.lastPolledAt ? box.lastPolledAt.getTime() : now.getTime()) - OVERLAP_MS);
    try {
      const messages = await fetcher(box, mailboxPassword(box, env), since);
      let stored = 0;
      let unmatched = 0;
      for (const msg of messages) {
        const done = await fileMail(db, shop, msg, ctx, { mailbox: box.address, claimUnmatched: true, now });
        stored += done.stored;
        if (done.stored && !matched(ctx, msg)) unmatched += done.stored;
      }
      await db.stockMailbox.update({ where: { id: box.id }, data: { lastPolledAt: now, lastError: null } });
      mailboxes.push({ address: box.address, read: messages.length, stored, unmatched });
    } catch (e) {
      const message = String(e?.responseText ?? e?.message ?? e).replace(/\s+/g, " ").slice(0, 240);
      await db.stockMailbox.update({ where: { id: box.id }, data: { lastError: message } });
      mailboxes.push({ address: box.address, error: message });
    }
  }
  await purgeOld(db, shop, now);
  return { ok: true, mailboxes };
}

const matched = (ctx, msg) => Boolean(matchSupplier({ from: msg.from, subject: msg.subject }, ctx.suppliers).supplier);
