// Supplier emails, all behind one switch on the Supplier master page (off by default):
//   1. price and data reminders, once per due date, to the supplier's own email (or the supplier test address while testing);
//   2. a flag plus an email to the admin addresses when a reminder is still unanswered after the flag wait (a new date moves the due date = answered);
//   3. the missing/extra products email after a stock list is applied automatically.
// Every send is recorded in SupplierEmailLog. The wording is editable (supplier-emails-rules.js has the draft).
import { hasFromAddress, mailFrom } from "../email/config.server.js";
import { enqueueEmails } from "../email/outbox.server.js";
import { loadCompany } from "../orders/company.server.js";
import { loadReminderMonths } from "../orders/supplier-master.server.js";
import { getNotifyEmails, parseEmailList } from "../settings/notify-emails.server.js";
import { KINDS, MAX_FLAG_DAYS, MIN_FLAG_DAYS, fill, listHtml, readTexts, reminderDue, textsOf, unanswered } from "./supplier-emails-rules.js";

const FROM_NAME = "Customer Service CFS UK";
const todayOf = (now) => now.toISOString().slice(0, 10);
const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const addresses = (text) => parseEmailList(String(text ?? "").replace(/;/g, ",")).list ?? [];

/** What the page shows: the switch, the wait, the admin addresses, the wording (saved or draft) and the latest sends. */
export async function emailSettings(db, shop) {
  const row = (await db.shopSetting.findFirst({ where: { shop }, select: { supplierEmailsOn: true, supplierEmailFlagDays: true, supplierEmailAdminTo: true, supplierEmailTexts: true } })) ?? {};
  const recent = await db.supplierEmailLog.findMany({ where: { shop }, orderBy: { sentAt: "desc" }, take: 50 });
  return {
    on: Boolean(row.supplierEmailsOn), flagDays: row.supplierEmailFlagDays ?? 30, adminTo: addresses(row.supplierEmailAdminTo), texts: textsOf(row.supplierEmailTexts),
    recent: recent.map((l) => ({ id: l.id, supplier: l.supplierName, kind: l.kind, recipient: l.recipient, sentAt: l.sentAt.toISOString(), flagged: Boolean(l.flaggedAt) })),
  };
}

export async function saveEmailSettings(db, shop, body, actor) {
  const data = {};
  if ("on" in body) data.supplierEmailsOn = Boolean(body.on);
  if ("flagDays" in body) {
    const n = Number.parseInt(body.flagDays, 10);
    if (!Number.isInteger(n) || n < MIN_FLAG_DAYS || n > MAX_FLAG_DAYS) return { ok: false, error: "bad_request", message: `Use a whole number of days from ${MIN_FLAG_DAYS} to ${MAX_FLAG_DAYS}.` };
    data.supplierEmailFlagDays = n;
  }
  if ("adminTo" in body) {
    const parsed = parseEmailList(String(body.adminTo ?? "").replace(/;/g, ","));
    if (parsed.error) return { ok: false, error: parsed.error, message: parsed.message };
    data.supplierEmailAdminTo = parsed.list.length ? parsed.list.join(", ") : null;
  }
  if (body.texts) {
    const read = readTexts(body.texts);
    if (read.error) return { ok: false, error: read.error, message: read.message };
    const old = (await db.shopSetting.findFirst({ where: { shop }, select: { supplierEmailTexts: true } }))?.supplierEmailTexts ?? {};
    const merged = { ...(old && typeof old === "object" ? old : {}), ...read.texts };
    for (const k of Object.keys(merged)) if (!merged[k]) delete merged[k]; // an empty text goes back to the draft
    data.supplierEmailTexts = merged;
  }
  const who = { updatedById: actor?.id ?? null, updatedByName: actor?.name ?? null };
  await db.shopSetting.upsert({ where: { shop }, create: { shop, ...data, ...who }, update: { ...data, ...who } });
  return { ok: true };
}

const draft = (shop, config, { to, subject, html, key, name, kind }) => ({
  shop, orderId: "supplier-email", orderName: name, templateKey: `supplier.${kind}`, templateVersion: 0, kind: "supplier_email", recipient: to,
  from: mailFrom(config, FROM_NAME, null), replyTo: null, subject, html, status: "queued", actorId: null, actorName: "Automatic", dedupeKey: key,
});

/** Who a supplier email goes to: the supplier test address while testing, else the supplier's own addresses. */
async function recipientsFor(db, shop, supplier) {
  const test = (await getNotifyEmails(db, shop).catch(() => null))?.supplierTestTo ?? [];
  return test.length ? test : addresses(supplier.supplierEmail);
}

/** Runs the reminders and the unanswered flag. Safe to run often: each reminder is sent once per due date. */
export async function runSupplierEmails(db, shop, { config, now = new Date() }) {
  const set = await db.shopSetting.findFirst({ where: { shop }, select: { supplierEmailsOn: true, supplierEmailFlagDays: true, supplierEmailAdminTo: true, supplierEmailTexts: true } });
  if (!set?.supplierEmailsOn) return { ok: true, off: true, reminders: 0, flagged: 0 };
  if (!hasFromAddress(config)) return { ok: false, code: "no_from_address" };
  const texts = textsOf(set.supplierEmailTexts);
  const months = await loadReminderMonths(db, shop);
  const company = (await loadCompany(db, shop)).legalName;
  const suppliers = await db.supplierMaster.findMany({ where: { shop, active: true } });
  const logs = await db.supplierEmailLog.findMany({ where: { shop, kind: { in: ["price", "data"] } } });
  let reminders = 0;
  for (const s of suppliers) {
    for (const kind of ["price", "data"]) {
      const need = reminderDue(s, kind, months, todayOf(now), logs);
      if (!need) continue;
      const to = await recipientsFor(db, shop, s);
      if (!to.length) continue;
      const vars = { supplier: s.name, what: KINDS[kind], date: need.date, company };
      const drafts = to.map((r) => draft(shop, config, { to: r, subject: fill(texts.reminderSubject, vars), html: fill(texts.reminderBody, vars, { html: true }), key: `supplier-reminder:${s.id}:${kind}:${need.due}:${r.toLowerCase()}`, name: s.name, kind: "reminder" }));
      const res = await enqueueEmails(db, drafts);
      await db.supplierEmailLog.create({ data: { shop, supplierId: s.id, supplierName: s.name, kind, dueKey: need.due, recipient: to.join(", "), sentAt: now } });
      if (!res.duplicate) reminders += to.length;
    }
  }
  // Unanswered: flag them, then tell the admins in one email.
  const late = unanswered(await db.supplierEmailLog.findMany({ where: { shop, kind: { in: ["price", "data"] }, flaggedAt: null } }), suppliers, months, set.supplierEmailFlagDays ?? 30, now);
  let flagged = 0;
  if (late.length) {
    for (const l of late) await db.supplierEmailLog.update({ where: { id: l.id }, data: { flaggedAt: now } });
    flagged = late.length;
    const admins = addresses(set.supplierEmailAdminTo);
    if (admins.length) {
      const rows = late.map((l) => `<li>${esc(l.supplierName)}: ${KINDS[l.kind]} asked ${l.sentAt.toISOString().slice(0, 10)}, not answered</li>`).join("");
      const html = `<p>These suppliers have not answered a reminder for ${set.supplierEmailFlagDays ?? 30} days or more:</p><ul>${rows}</ul><p>They are flagged on the Supplier master page (Supplier emails).</p>`;
      const day = todayOf(now);
      const res = await enqueueEmails(db, admins.map((a) => draft(shop, config, { to: a, subject: `Suppliers not answering (${late.length})`, html, key: `supplier-unanswered:${day}:${a.toLowerCase()}:${late.map((l) => l.id).join(",").slice(0, 120)}`, name: "Supplier reminders", kind: "unanswered" })));
      if (!res.duplicate) await db.supplierEmailLog.updateMany({ where: { id: { in: late.map((l) => l.id) } }, data: { adminEmailedAt: now } });
    }
  }
  return { ok: true, reminders, flagged };
}

/** After a stock list was applied: tell the supplier which products did not match. lists = { notInList, notInShopify } as the preview gives them. */
export async function queueMissingExtra(db, shop, supplier, lists, { config, now = new Date() }) {
  const set = await db.shopSetting.findFirst({ where: { shop }, select: { supplierEmailsOn: true, supplierEmailTexts: true } });
  if (!set?.supplierEmailsOn || !hasFromAddress(config)) return { ok: true, skipped: true };
  const html0 = listHtml(lists);
  if (!html0) return { ok: true, skipped: true };
  const to = await recipientsFor(db, shop, supplier);
  if (!to.length) return { ok: true, skipped: true };
  const texts = textsOf(set.supplierEmailTexts);
  const vars = { supplier: supplier.name, list: html0, company: (await loadCompany(db, shop)).legalName };
  const day = todayOf(now);
  const res = await enqueueEmails(db, to.map((r) => draft(shop, config, { to: r, subject: fill(texts.missingSubject, vars), html: fill(texts.missingBody, vars, { html: true, rawKeys: ["list"] }), key: `supplier-missing:${supplier.id}:${day}:${r.toLowerCase()}`, name: supplier.name, kind: "missing_extra" })));
  if (!res.duplicate) await db.supplierEmailLog.create({ data: { shop, supplierId: supplier.id, supplierName: supplier.name, kind: "missing_extra", dueKey: day, recipient: to.join(", "), sentAt: now } });
  return { ok: true, queued: !res.duplicate };
}
