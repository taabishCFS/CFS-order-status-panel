// The numbers on the Support reports page, worked out from plain rows (no database), so they can be tested.

const ACTIVE = ["new", "open", "pending"];
const HOUR = 3600 * 1000;
const day = (d) => new Date(d).toISOString().slice(0, 10);
const avg = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);

/** Hours between two dates, or null when either is missing or the order is wrong. */
export function hoursBetween(from, to) {
  if (!from || !to) return null;
  const h = (new Date(to).getTime() - new Date(from).getTime()) / HOUR;
  return Number.isFinite(h) && h >= 0 ? h : null;
}

/** "45 min", "3.5 h", "2.1 days" or "-" for no figure. */
export function durationText(hours) {
  if (hours === null || hours === undefined || !Number.isFinite(hours)) return "-";
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min`;
  if (hours < 48) return `${Math.round(hours * 10) / 10} h`;
  return `${Math.round((hours / 24) * 10) / 10} days`;
}

/**
 * One group's figures. tickets: [{ id, status, firstMessageAt, resolvedAt }]; firstReply / firstAction: Map ticketId -> Date.
 * Returns { created, toDo, resolved, avgFirstActionHours, avgFirstReplyHours, avgResolutionHours }.
 */
function figures(tickets, firstReply, firstAction) {
  const done = tickets.filter((t) => t.status === "resolved" || t.status === "closed");
  return {
    created: tickets.length,
    toDo: tickets.filter((t) => ACTIVE.includes(t.status)).length,
    resolved: done.length,
    avgFirstActionHours: avg(tickets.map((t) => hoursBetween(t.firstMessageAt, firstAction.get(t.id))).filter((h) => h !== null)),
    avgFirstReplyHours: avg(tickets.map((t) => hoursBetween(t.firstMessageAt, firstReply.get(t.id))).filter((h) => h !== null)),
    avgResolutionHours: avg(done.map((t) => hoursBetween(t.firstMessageAt, t.resolvedAt)).filter((h) => h !== null)),
  };
}

/**
 * The report for the tickets that arrived in the chosen dates. tickets carry { id, department, ownerId, ownerName, queue, status, firstMessageAt, resolvedAt }.
 * Returns { summary, byDepartment: [{ name, ...figures }], byPerson: [{ name, ...figures }], byDay: [{ day, created }] }, biggest group first.
 */
export function buildReport(tickets, firstReply = new Map(), firstAction = new Map()) {
  const group = (keyOf, nameOf) => {
    const map = new Map();
    for (const t of tickets) {
      const key = keyOf(t);
      if (!map.has(key)) map.set(key, { name: nameOf(t), list: [] });
      map.get(key).list.push(t);
    }
    return [...map.values()].map((g) => ({ name: g.name, ...figures(g.list, firstReply, firstAction) })).sort((a, b) => b.created - a.created || a.name.localeCompare(b.name));
  };
  const days = new Map();
  for (const t of tickets) days.set(day(t.firstMessageAt), (days.get(day(t.firstMessageAt)) ?? 0) + 1);
  return {
    summary: figures(tickets, firstReply, firstAction),
    byDepartment: group((t) => t.department ?? "", (t) => t.department ?? "Unsorted"),
    byPerson: group((t) => t.ownerId ?? "", (t) => t.ownerName ?? "Nobody"),
    byDay: [...days.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([d, created]) => ({ day: d, created })),
  };
}

/** The first date of each ticket in `rows` ([{ ticketId, at }]), as a Map. */
export function firstByTicket(rows) {
  const out = new Map();
  for (const r of rows) {
    const t = new Date(r.at).getTime();
    if (!out.has(r.ticketId) || t < out.get(r.ticketId).getTime()) out.set(r.ticketId, new Date(r.at));
  }
  return out;
}
