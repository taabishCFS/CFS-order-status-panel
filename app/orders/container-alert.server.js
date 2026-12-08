// The old cronIncomingContainerAlert job: every day, email staff a table of containers due in 2 days and in 7 days.
// One email per day-count that has containers, sent to each alert address; a repeat run on the same day queues nothing new.
import { enqueueEmails } from "../email/outbox.server.js";
import { ukDate } from "./container-stock-rules.js";

export const ALERT_DAYS = [2, 7];
// The five addresses the old job mailed. CONTAINER_ALERT_TO (comma separated) replaces them.
export const OLD_ALERT_TO = ["prvnupdy@gmail.com", "heena@cfsonline.co.uk", "sameershaikh@cfsonline.co.uk", "customerservice@cfsonline.co.uk", "junaid@cfsonline.co.uk"];

export const alertRecipients = (env = process.env) => {
  const set = String(env.CONTAINER_ALERT_TO ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return set.length ? set : OLD_ALERT_TO;
};

const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const dayStart = (today, plusDays) => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + plusDays));

/** The old email's table: Container No., Vendor, Item(s), Date. */
export function alertHtml(rows) {
  const body = rows.map((r) => `<tr><td align="center">Container ${esc(r.containerNo)}</td><td align="center">${esc(r.itemVendor)}</td><td>${esc(r.productName)}</td><td align="center">${ukDate(r.expectedDate)}</td></tr>`).join("");
  return `<table width="100%" border="1"><tr><th>Container No.</th><th>Vendor</th><th>Item(s)</th><th>Date</th></tr>${body}</table>`;
}

/** Containers expected on one day (today plus `plusDays`), ordered by vendor like the old job. */
export const containersDueOn = (db, shop, today, plusDays) =>
  db.containerStock.findMany({
    where: { shop, expectedDate: { gte: dayStart(today, plusDays), lt: dayStart(today, plusDays + 1) } },
    orderBy: [{ itemVendor: "asc" }, { id: "asc" }],
  });

/** Queues the two alerts. Returns { queued, days: [{ days, date, rows }] }. */
export async function queueContainerAlerts(db, { shop, today = new Date(), config, to = alertRecipients() }) {
  if (!config.enabled) return { ok: false, code: "email_off" };
  if (!config.fromAddress) return { ok: false, code: "no_from_address" };
  const days = [];
  let queued = 0;
  for (const plus of ALERT_DAYS) {
    const rows = await containersDueOn(db, shop, today, plus);
    const date = ukDate(dayStart(today, plus));
    days.push({ days: plus, date, rows: rows.length });
    if (rows.length === 0) continue;
    const html = alertHtml(rows);
    const drafts = to.map((recipient) => ({
      shop, orderId: "container-alert", orderName: "Container alert", templateKey: "container.alert", templateVersion: 0, kind: "container_alert", recipient,
      from: `Customer Service CFS UK <${config.fromAddress}>`, replyTo: null, subject: `Container Date : ${date}`, html, status: "queued", actorId: null, actorName: "Daily job",
      dedupeKey: `container-alert:${date}:${recipient.toLowerCase()}`,
    }));
    const res = await enqueueEmails(db, drafts);
    if (!res.duplicate) queued += drafts.length;
  }
  return { ok: true, queued, days };
}
