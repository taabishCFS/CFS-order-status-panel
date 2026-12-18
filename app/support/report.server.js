// The Support reports page: how many tickets came in, who is working them and how fast.
import { buildReport, firstByTicket } from "./report-rules.js";

const MAX_TICKETS = 5000;
const STAFF_KINDS = ["status", "assigned", "note", "department", "linked"];
const dayOnly = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s ?? "")) ? String(s) : "");

/** { from, to, queue } from the address; the last 30 days when no dates are given. */
export function parseReportParams(sp, now = new Date()) {
  const to = dayOnly(sp.get("to")) || now.toISOString().slice(0, 10);
  const from = dayOnly(sp.get("from")) || new Date(new Date(`${to}T00:00:00Z`).getTime() - 29 * 86400000).toISOString().slice(0, 10);
  return { from: from <= to ? from : to, to, queue: ["support", "sales"].includes(sp.get("queue") ?? "") ? sp.get("queue") : "" };
}

/** The report for tickets that arrived from `from` to `to` (whole days), plus what is still to do right now. */
export async function supportReport(db, shop, { from, to, queue }) {
  const where = { shop, mergedIntoId: null, firstMessageAt: { gte: new Date(`${from}T00:00:00.000Z`), lte: new Date(`${to}T23:59:59.999Z`) }, ...(queue ? { queue } : {}) };
  const tickets = await db.supportTicket.findMany({ where, orderBy: { firstMessageAt: "asc" }, take: MAX_TICKETS });
  const ids = tickets.map((t) => t.id);
  const [replies, actions, toDoNow] = await Promise.all([
    ids.length ? db.supportMessage.findMany({ where: { shop, ticketId: { in: ids }, direction: "out" }, select: { ticketId: true, sentAt: true } }) : [],
    ids.length ? db.supportEvent.findMany({ where: { shop, ticketId: { in: ids }, kind: { in: STAFF_KINDS } }, select: { ticketId: true, at: true, actorName: true } }) : [],
    db.supportTicket.count({ where: { shop, status: { in: ["new", "open", "pending"] }, ...(queue ? { queue } : {}) } }),
  ]);
  const report = buildReport(tickets, firstByTicket(replies.map((r) => ({ ticketId: r.ticketId, at: r.sentAt }))), firstByTicket(actions.map((a) => ({ ticketId: a.ticketId, at: a.at }))));
  return { ...report, from, to, queue, capped: tickets.length >= MAX_TICKETS, toDoNow };
}
