// The support tickets panel's database work: reading mail into tickets, finding the orders they are about, the ticket list and the changes
// staff make (status, department, owner, notes). `db` is the app's client; pass scopedDb() when order reads should cover every linked store.
import { hasFromAddress, mailFrom } from "../email/config.server.js";
import { loadSignature } from "./signature.server.js";
import { ACTIVE, DEFAULT_DEPARTMENTS, DEFAULT_MAILBOXES, STATUSES, blockingRule, classifyDepartment, cleanRulePattern, isAutoSender, isOverdue, isBrandSender, isNotCustomerSubject, isSupplierSender, plainPostcode, senderRulePattern, postcodesIn, isStatus, orderNumbersIn, pickOwner, statusAfterCustomerMessage } from "./support-rules.js";

const MAX_TEXT = 20000;
const MAX_SUBJECT = 300;
const clip = (s, n) => String(s ?? "").slice(0, n);
const emailOf = (s) => String(s ?? "").trim().toLowerCase();

/** Makes sure this shop has the team's three mailboxes and the starting departments. Safe to call every time. */
export async function ensureDefaults(db, shop) {
  const [boxes, depts] = await Promise.all([db.supportMailbox.findMany({ where: { shop } }), db.supportDepartment.findMany({ where: { shop } })]);
  for (const m of DEFAULT_MAILBOXES) {
    if (!boxes.some((b) => b.address === m.address)) await db.supportMailbox.create({ data: { shop, ...m } });
  }
  for (const d of DEFAULT_DEPARTMENTS) {
    if (!depts.some((x) => x.name === d.name)) await db.supportDepartment.create({ data: { shop, ...d } });
  }
}

async function event(db, shop, ticketId, actorName, kind, detail = "") {
  await db.supportEvent.create({ data: { shop, ticketId, actorName: actorName || "System", kind, detail: clip(detail, 500) } });
}

/** How many active tickets each staff id holds, as a Map. */
async function workload(db, shop) {
  const groups = await db.supportTicket.groupBy({ by: ["ownerId"], where: { shop, ownerId: { not: null }, status: { in: ACTIVE } }, _count: { _all: true } });
  return new Map(groups.map((g) => [g.ownerId, g._count._all]));
}

/** The staff of a department as [{ staffId, name }], in the department's order. */
async function departmentStaff(db, shop, dept) {
  if (!dept?.staffIds?.length) return [];
  const rows = await db.staffMember.findMany({ where: { shop, staffId: { in: dept.staffIds } }, select: { staffId: true, name: true } });
  return dept.staffIds.map((id) => rows.find((r) => r.staffId === id)).filter(Boolean);
}

/**
 * The orders a text and a customer address point to: order numbers written in the text first, then orders placed with that email address.
 * Returns [{ orderId, orderShop, orderName, matchedBy }], at most 8.
 */
export async function matchOrders(db, shop, { text, email }) {
  const found = new Map();
  const numbers = orderNumbersIn(text).slice(0, 6);
  if (numbers.length) {
    const names = [...new Set(numbers.flatMap((n) => [`#${n.digits}`, n.digits, ...(n.prefix ? [`${n.prefix}${n.digits}`] : [])]))];
    const rows = await db.order.findMany({ where: { shop, name: { in: names } }, select: { orderId: true, shop: true, name: true, site: true } });
    for (const n of numbers) {
      for (const r of rows) {
        const hit = n.prefix
          ? r.name.toUpperCase() === `${n.prefix}${n.digits}` || (r.name === `#${n.digits}` && String(r.site ?? "").toUpperCase() === n.prefix)
          : r.name === `#${n.digits}`;
        if (hit && !found.has(r.orderId)) found.set(r.orderId, { orderId: r.orderId, orderShop: r.shop, orderName: r.name, matchedBy: "number" });
      }
    }
  }
  const mail = emailOf(email);
  if (mail && found.size < 8) {
    const rows = await db.order.findMany({ where: { shop, email: { equals: mail, mode: "insensitive" } }, orderBy: { createdAt: "desc" }, take: 20, select: { orderId: true, shop: true, name: true, postcode: true } });
    // A postcode in the text only ever narrows the customer's own orders (same email address): it is never used on its own.
    const codes = postcodesIn(text);
    const both = codes.length ? rows.filter((r) => codes.includes(plainPostcode(r.postcode))) : [];
    for (const r of (both.length ? both : rows).slice(0, 5)) if (!found.has(r.orderId)) found.set(r.orderId, { orderId: r.orderId, orderShop: r.shop, orderName: r.name, matchedBy: both.length ? "email+postcode" : "email" });
  }
  return [...found.values()].slice(0, 8);
}

async function linkOrders(db, shop, ticketId, matches) {
  const have = new Set((await db.supportTicketOrder.findMany({ where: { shop, ticketId }, select: { orderId: true } })).map((r) => r.orderId));
  let added = 0;
  for (const m of matches) {
    if (have.has(m.orderId)) continue;
    await db.supportTicketOrder.create({ data: { shop, ticketId, ...m } });
    added += 1;
  }
  if (added) await syncBrands(db, shop, ticketId);
  return added;
}

/** Keeps the ticket's brands in step with the orders linked to it (the brands on those orders), for the Brand filter. */
export async function syncBrands(db, shop, ticketId) {
  const links = await db.supportTicketOrder.findMany({ where: { shop, ticketId }, select: { orderId: true } });
  const orders = links.length ? await db.order.findMany({ where: { orderId: { in: links.map((l) => l.orderId) } }, select: { brands: true } }) : [];
  const brands = [...new Set(orders.flatMap((o) => o.brands ?? []).map((b) => String(b).trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)).slice(0, 12);
  await db.supportTicket.update({ where: { id: ticketId }, data: { brands } });
}

/**
 * Takes one message (read from a mailbox, or logged by hand) into the tickets. input = { mailboxId, threadKey, externalId?, direction: "in" | "out",
 * from, fromName?, to?, subject, bodyText, sentAt?, actorName? }. A message already taken in (same externalId) is ignored, so a mailbox can be
 * read again safely. Mail from our own addresses and no-reply senders is skipped.
 * Returns { ok: true, ticketId, created, duplicate? } or { ok: true, skipped } or { ok: false, error }.
 */
export async function ingestMessage(db, shop, input) {
  const direction = input.direction === "out" ? "out" : "in";
  let supplierMail = false;
  const mailbox = await db.supportMailbox.findFirst({ where: { shop, id: input.mailboxId } });
  if (!mailbox) return { ok: false, error: "no_mailbox" };
  const threadKey = clip(input.threadKey, 200).trim();
  const customer = emailOf(direction === "in" ? input.from : input.to);
  if (!threadKey || !customer) return { ok: false, error: "bad_request" };
  const own = (await db.supportMailbox.findMany({ where: { shop }, select: { address: true } })).map((m) => m.address);
  if (direction === "in" && isAutoSender(customer, own)) return { ok: true, skipped: "automatic_sender" };
  if (direction === "in" && input.isBulk) return { ok: true, skipped: "bulk_mail" };
  const suppliers = direction === "in" ? await db.supplierContact.findMany({ where: { shop }, select: { brand: true, email: true, cc: true } }) : [];
  if (direction === "in" && (isSupplierSender(customer, suppliers) || isBrandSender(input.fromName, customer, suppliers))) {
    // A supplier's answer to one of our supplier tickets (its number is in the subject) joins that ticket; any other supplier mail is not a ticket.
    const ref = /supplier ticket #(\d+)/i.exec(String(input.subject ?? ""));
    const mine = ref ? await db.supportTicket.findFirst({ where: { shop, number: Number(ref[1]), kind: "supplier" } }) : null;
    if (!mine) {
      // Any other mail from a supplier is only a ticket when it is about one of our orders (it names an order number) or continues a thread we already have;
      // stock sheets, price lists and offers are not tickets. It is kept as a supplier ticket, under Supplier tickets.
      const known = await db.supportTicket.findFirst({ where: { shop, mailboxId: mailbox.id, threadKey }, select: { id: true } });
      if (!known && !(await matchOrders(db, shop, { text: `${input.subject ?? ""}\n${input.bodyText ?? ""}`, email: "" })).length) return { ok: true, skipped: "supplier_sender" };
      supplierMail = true;
    } else {
    const at = input.sentAt ? new Date(input.sentAt) : new Date();
    if (input.externalId && (await db.supportMessage.findFirst({ where: { shop, ticketId: mine.id, externalId: input.externalId }, select: { id: true } }))) return { ok: true, ticketId: mine.id, created: false, duplicate: true };
    await db.supportMessage.create({ data: { shop, ticketId: mine.id, externalId: input.externalId ?? null, direction: "in", fromAddr: customer, toAddr: emailOf(input.to), authorName: clip(input.fromName, 120) || null, bodyText: clip(input.bodyText, MAX_TEXT), sentAt: at } });
    await db.supportTicket.update({ where: { id: mine.id }, data: { lastMessageAt: at, lastCustomerAt: at, status: mine.status === "closed" ? "closed" : "open", resolvedAt: null } });
    await event(db, shop, mine.id, "Supplier", "reopened", "the supplier replied");
    return { ok: true, ticketId: mine.id, created: false };
    }
  }
  if (direction === "in" && isNotCustomerSubject(input.subject)) return { ok: true, skipped: "not_customer_mail" };
  if (direction === "in" && !input.ignoreRules) {
    const rule = blockingRule(await db.supportRule.findMany({ where: { shop } }), { from: customer, subject: input.subject });
    if (rule) return { ok: true, skipped: "blocked_by_rule" };
  }

  const sentAt = input.sentAt ? new Date(input.sentAt) : new Date();
  const subject = clip(input.subject, MAX_SUBJECT).trim() || "(no subject)";
  const bodyText = clip(input.bodyText, MAX_TEXT);
  let ticket = await db.supportTicket.findFirst({ where: { shop, mailboxId: mailbox.id, threadKey } });
  let created = false;
  // Mail on a thread that was merged into another ticket joins that ticket.
  if (ticket?.mergedIntoId) ticket = (await db.supportTicket.findFirst({ where: { shop, id: ticket.mergedIntoId } })) ?? ticket;
  // Mail we sent from the mailbox itself (read back from Gmail) only joins a ticket that already exists; it never opens one.
  if (!ticket && input.attachOnly) return { ok: true, skipped: "no_ticket" };

  if (ticket && input.externalId) {
    const same = await db.supportMessage.findFirst({ where: { shop, ticketId: ticket.id, externalId: input.externalId }, select: { id: true } });
    if (same) return { ok: true, ticketId: ticket.id, created: false, duplicate: true };
  }

  if (!ticket) {
    const departments = supplierMail ? [] : await db.supportDepartment.findMany({ where: { shop, active: true } });
    const named = mailbox.defaultDepartment ? departments.find((d) => d.name === mailbox.defaultDepartment) : null;
    const department = supplierMail ? null : named?.name ?? mailbox.defaultDepartment ?? classifyDepartment(subject, bodyText, departments) ?? null;
    const dept = departments.find((d) => d.name === department);
    // The department's own people when it has any ticked; otherwise everyone on the staff list. Whoever has the fewest tickets still to do gets it.
    const team = await departmentStaff(db, shop, dept);
    const owner = supplierMail ? null : pickOwner(team.length ? team : await listPeople(db, shop), await workload(db, shop));
    ticket = await db.supportTicket.create({
      data: {
        shop, mailboxId: mailbox.id, threadKey, subject, customerEmail: customer, customerName: clip(input.fromName, 120), queue: mailbox.queue, department,
        ownerId: owner?.staffId ?? null, ownerName: owner?.name ?? null, status: "new", firstMessageAt: sentAt, lastMessageAt: sentAt,
        lastCustomerAt: direction === "in" ? sentAt : null, lastStaffAt: direction === "out" ? sentAt : null, kind: supplierMail ? "supplier" : "customer",
      },
    });
    created = true;
    await event(db, shop, ticket.id, input.actorName, "created", `${mailbox.name}${department ? `, ${department}` : ""}${owner ? `, owner ${owner.name}` : ""}`);
  }

  await db.supportMessage.create({
    data: {
      shop, ticketId: ticket.id, externalId: input.externalId ?? null, direction, fromAddr: emailOf(input.from), toAddr: emailOf(input.to),
      authorName: clip(input.fromName ?? input.actorName, 120) || null, bodyText, sentAt,
    },
  });

  if (!created) {
    const patch = { lastMessageAt: sentAt > ticket.lastMessageAt ? sentAt : ticket.lastMessageAt };
    if (direction === "in") {
      patch.lastCustomerAt = sentAt;
      const next = statusAfterCustomerMessage(ticket.status);
      if (next !== ticket.status) {
        patch.status = next;
        patch.resolvedAt = null;
        await event(db, shop, ticket.id, "Customer", "reopened", `${ticket.status} to ${next}`);
      }
    } else {
      patch.lastStaffAt = sentAt;
      if (ticket.status === "new" || ticket.status === "open") patch.status = "pending";
    }
    await db.supportTicket.update({ where: { id: ticket.id }, data: patch });
  }

  if (direction === "in") await linkOrders(db, shop, ticket.id, await matchOrders(db, shop, { text: `${subject}\n${bodyText}`, email: ticket.kind === "supplier" ? "" : customer }));
  return { ok: true, ticketId: ticket.id, created };
}

/** A staff member logs an enquiry by hand (a phone call, a website form): the same as a message arriving in the chosen mailbox. */
export async function createManualTicket(db, shop, { mailboxId, customerEmail, customerName, subject, bodyText }, actor) {
  const email = emailOf(customerEmail);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, error: "bad_email" };
  if (!String(subject ?? "").trim() || !String(bodyText ?? "").trim()) return { ok: false, error: "bad_request" };
  return ingestMessage(db, shop, {
    mailboxId, threadKey: `manual-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, direction: "in",
    from: email, fromName: customerName, to: "", subject, bodyText, actorName: actor?.name,
  });
}

const TABS = { new: ["new"], open: ["open"], pending: ["pending"], resolved: ["resolved"], closed: ["closed"] };
export const PAGE_SIZE = 20;

/** The filter for the ticket list from { tab, queue, department, owner, q, staffId }. tab: a status, "active" (the default), "all", "mine" or "unassigned". */
export function ticketWhere(shop, p) {
  const q = String(p.q ?? "").trim();
  // Typing in Search looks through every ticket: customer and supplier, whatever the status (the tab is ignored; the other filters still apply).
  const where = q ? { shop, mergedIntoId: null } : { shop, mergedIntoId: null, kind: p.tab === "supplier" ? "supplier" : { not: "supplier" } };
  const tab = q ? "all" : p.tab ?? "active";
  if (tab === "supplier") where.status = { in: ["new", "open", "pending", "resolved"] };
  else if (TABS[tab]) where.status = { in: TABS[tab] };
  else if (tab === "active") where.status = { in: ACTIVE };
  else if (tab === "mine") { where.ownerId = p.staffId ?? "none"; where.status = { in: ACTIVE }; }
  else if (tab === "unassigned") { where.ownerId = null; where.status = { in: ACTIVE }; }
  else if (tab === "review") { where.department = null; where.status = { in: ACTIVE }; }
  else if (tab === "flagged") where.id = { in: p.flaggedIds ?? [] };
  if (p.brand) where.brands = { has: p.brand };
  if (p.queue) where.queue = p.queue;
  if (p.department) where.department = p.department === "none" ? null : p.department;
  if (p.owner) where.ownerId = p.owner === "none" ? null : p.owner;
  if (q) {
    const num = /^#?(\d{1,9})$/.exec(q);
    where.OR = [
      { subject: { contains: q, mode: "insensitive" } }, { customerEmail: { contains: q, mode: "insensitive" } }, { customerName: { contains: q, mode: "insensitive" } },
      ...(num ? [{ number: Number(num[1]) }] : []),
    ];
  }
  return where;
}

export function parseTicketParams(sp) {
  const page = Math.max(1, Number.parseInt(sp.get("page") ?? "1", 10) || 1);
  const ps = [20, 50, 100].includes(Number(sp.get("ps"))) ? Number(sp.get("ps")) : PAGE_SIZE;
  const tab = sp.get("tab") ?? "active";
  return {
    tab: [...STATUSES, "active", "all", "mine", "unassigned", "review", "flagged", "supplier"].includes(tab) ? tab : "active",
    queue: ["support", "sales"].includes(sp.get("queue") ?? "") ? sp.get("queue") : "",
    department: (sp.get("department") ?? "").slice(0, 80), brand: (sp.get("brand") ?? "").slice(0, 80), owner: (sp.get("owner") ?? "").slice(0, 80), q: (sp.get("q") ?? "").slice(0, 100), page, ps,
  };
}

const rowOf = (t) => ({
  id: t.id, number: t.number, subject: t.subject, customerEmail: t.customerEmail, customerName: t.customerName, queue: t.queue, department: t.department,
  ownerId: t.ownerId, ownerName: t.ownerName, status: t.status, lastMessageAt: t.lastMessageAt, lastCustomerAt: t.lastCustomerAt, lastStaffAt: t.lastStaffAt, createdAt: t.createdAt,
  priority: t.priority ?? "normal", assignedBy: t.assignedBy ?? "auto", brands: t.brands ?? [], overdue: t.kind === "supplier" ? false : isOverdue(t), kind: t.kind ?? "customer", parentId: t.parentId ?? null,
  waiting: Boolean(t.lastCustomerAt && (!t.lastStaffAt || t.lastCustomerAt > t.lastStaffAt) && ACTIVE.includes(t.status)),
});

/** One page of tickets with the tab counts, the departments and the staff to choose from. */
/** Tickets waiting more than 24 hours for an answer: [{ id, number, subject, ownerId, ownerName, customerEmail, lastCustomerAt }], oldest first. */
export async function overdueTickets(db, shop, now = Date.now()) {
  const cutoff = new Date(now - 24 * 3600 * 1000);
  const rows = await db.supportTicket.findMany({ where: { shop, mergedIntoId: null, kind: { not: "supplier" }, status: { in: ACTIVE }, lastCustomerAt: { lt: cutoff } }, orderBy: { lastCustomerAt: "asc" }, take: 500 });
  return rows.filter((t) => isOverdue(t, now));
}

export async function listTickets(db, shop, params, staff, { manager = false } = {}) {
  await ensureDefaults(db, shop);
  const late = manager ? await overdueTickets(db, shop) : [];
  if (params.tab === "flagged" && !manager) return { error: "forbidden" };
  const where = ticketWhere(shop, { ...params, staffId: staff?.id, flaggedIds: late.map((t) => t.id) });
  const total = await db.supportTicket.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / params.ps));
  const page = Math.min(params.page, pageCount);
  const found = await db.supportTicket.findMany({ where, orderBy: [{ lastMessageAt: "desc" }, { number: "desc" }], skip: (page - 1) * params.ps, take: params.ps });
  const base = { shop, kind: { not: "supplier" }, ...(params.queue ? { queue: params.queue } : {}) };
  const byStatus = await db.supportTicket.groupBy({ by: ["status"], where: base, _count: { _all: true } });
  const count = (s) => byStatus.find((g) => g.status === s)?._count._all ?? 0;
  const counts = { all: byStatus.reduce((n, g) => n + g._count._all, 0), active: ACTIVE.reduce((n, s) => n + count(s), 0) };
  for (const s of STATUSES) counts[s] = count(s);
  counts.mine = staff?.id ? await db.supportTicket.count({ where: { ...base, ownerId: staff.id, status: { in: ACTIVE } } }) : 0;
  counts.unassigned = await db.supportTicket.count({ where: { ...base, ownerId: null, status: { in: ACTIVE } } });
  counts.review = await db.supportTicket.count({ where: { ...base, mergedIntoId: null, department: null, status: { in: ACTIVE } } });
  counts.flagged = late.length;
  counts.supplier = await db.supportTicket.count({ where: { shop, kind: "supplier", status: { in: ["new", "open", "pending", "resolved"] } } });
  const [departments, members, withBrands] = await Promise.all([db.supportDepartment.findMany({ where: { shop, active: true }, orderBy: { name: "asc" } }), listPeople(db, shop), db.supportTicket.findMany({ where: { shop, mergedIntoId: null, kind: { not: "supplier" } }, select: { brands: true }, take: 2000 })]);
  const brands = [...new Set(withBrands.flatMap((t) => t.brands ?? []))].sort((a, b) => a.localeCompare(b));
  // Tickets per person: still open (every tab) and flagged (managers only). ownerId null = nobody.
  const openBy = await db.supportTicket.groupBy({ by: ["ownerId"], where: { ...base, mergedIntoId: null, status: { in: ACTIVE } }, _count: { _all: true } });
  const lateBy = new Map();
  for (const t of late) lateBy.set(t.ownerId ?? null, (lateBy.get(t.ownerId ?? null) ?? 0) + 1);
  const people = members.map((m) => ({ staffId: m.staffId, name: m.name, open: openBy.find((g) => g.ownerId === m.staffId)?._count._all ?? 0, flagged: lateBy.get(m.staffId) ?? 0 }));
  people.push({ staffId: null, name: "Unassigned", open: openBy.find((g) => g.ownerId == null)?._count._all ?? 0, flagged: lateBy.get(null) ?? 0 });
  return { rows: found.map(rowOf), total, page, pageCount, ps: params.ps, counts, people, departments: departments.map((d) => ({ name: d.name, queue: d.queue })), staff: members, brands, manager };
}

export async function listPeople(db, shop) {
  return (await db.staffMember.findMany({ where: { shop }, select: { staffId: true, name: true }, orderBy: { name: "asc" } })).map((s) => ({ staffId: s.staffId, name: s.name }));
}

/** One ticket with its conversation (oldest first), linked orders and history. null when it does not exist. */
/** Notes in the history that this staff member opened the ticket. Once per person per UK day, so the history does not fill up. */
export async function noteOpened(db, shop, ticketId, staff, now = new Date()) {
  if (!staff?.name) return false;
  const day = now.toLocaleDateString("en-CA", { timeZone: "Europe/London" });
  const recent = await db.supportEvent.findMany({ where: { shop, ticketId, kind: "opened", actorName: staff.name }, orderBy: { at: "desc" }, take: 1 });
  if (recent[0] && new Date(recent[0].at).toLocaleDateString("en-CA", { timeZone: "Europe/London" }) === day) return false;
  await db.supportEvent.create({ data: { shop, ticketId, at: now, actorName: staff.name, kind: "opened", detail: "" } });
  return true;
}

export async function getTicket(db, shop, id) {
  const t = await db.supportTicket.findFirst({ where: { shop, id } });
  if (!t) return null;
  const [messages, orders, events, mailbox, departments, staff] = await Promise.all([
    db.supportMessage.findMany({ where: { shop, ticketId: id }, orderBy: { sentAt: "asc" } }),
    db.supportTicketOrder.findMany({ where: { shop, ticketId: id } }),
    db.supportEvent.findMany({ where: { shop, ticketId: id }, orderBy: { at: "desc" }, take: 100 }),
    db.supportMailbox.findFirst({ where: { shop, id: t.mailboxId }, select: { address: true, name: true } }),
    db.supportDepartment.findMany({ where: { shop, active: true }, orderBy: { name: "asc" } }),
    listPeople(db, shop),
  ]);
  const into = t.mergedIntoId ? await db.supportTicket.findFirst({ where: { shop, id: t.mergedIntoId } }) : null;
  const parent = t.parentId ? await db.supportTicket.findFirst({ where: { shop, id: t.parentId } }) : null;
  const children = t.kind === "supplier" ? [] : await db.supportTicket.findMany({ where: { shop, parentId: t.id }, orderBy: { number: "asc" } });
  return {
    related: { parent: parent ? { id: parent.id, number: parent.number, subject: parent.subject } : null, suppliers: children.map((c) => ({ id: c.id, number: c.number, subject: c.subject, status: c.status, brand: c.customerName })) },
    ticket: { ...rowOf(t), mailbox: mailbox ? { address: mailbox.address, name: mailbox.name } : null, mergedInto: into ? { id: into.id, number: into.number } : null },
    messages: messages.map((m) => ({ id: m.id, direction: m.direction, fromAddr: m.fromAddr, toAddr: m.toAddr, authorName: m.authorName, bodyText: m.bodyText, sentAt: m.sentAt })),
    orders: orders.map((o) => ({ orderId: o.orderId, orderShop: o.orderShop, orderName: o.orderName, matchedBy: o.matchedBy })),
    events: events.map((e) => ({ id: e.id, at: e.at, actorName: e.actorName, kind: e.kind, detail: e.detail })),
    departments: departments.map((d) => ({ name: d.name, queue: d.queue })),
    staff,
  };
}

/** Tickets linked to one order: [{ id, number, subject, status, department, ownerName }], newest first. */
const escHtml = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** What the Create supplier ticket form starts with: the brands on the ticket's orders with their supplier address, and a template message. */
export async function supplierTicketDraft(db, shop, ticketId, actor) {
  const t = await db.supportTicket.findFirst({ where: { shop, id: ticketId } });
  if (!t || t.kind === "supplier") return null;
  const orders = await db.supportTicketOrder.findMany({ where: { shop, ticketId } });
  const orderIds = orders.map((o) => o.orderId);
  const lines = orderIds.length && db.orderLine ? await db.orderLine.findMany({ where: { shop, orderId: { in: orderIds } } }) : [];
  const names = new Map(orders.map((o) => [o.orderId, o.orderName]));
  const found = [...new Set([...(t.brands ?? []), ...lines.map((l) => l.vendor).filter(Boolean)])].sort((a, b) => a.localeCompare(b));
  const contacts = found.length ? await db.supplierContact.findMany({ where: { shop, brand: { in: found } } }) : [];
  const brands = found.map((brand) => {
    const c = contacts.find((x) => x.brand === brand);
    const mine = lines.filter((l) => l.vendor === brand);
    const items = mine.map((l) => `- ${l.quantity} x ${l.title}${l.variantTitle ? ` (${l.variantTitle})` : ""}, order ${names.get(l.orderId) ?? ""}`).join("\n");
    const orderNames = [...new Set(mine.map((l) => names.get(l.orderId)).filter(Boolean))];
    const body = `Hello,\n\nWe have a customer query about ${orderNames.length ? `order ${orderNames.join(", ")}` : "an order"}:\n${items || "- (add the item)"}\n\nThe customer wrote: ${clip(t.subject, 120)}\n\nPlease can you look into this and let us know what you can do, and how soon.\n\nKind regards\n${actor?.name ?? "Customer Service"}\nCustomer Service CFS UK`;
    return { brand, email: c?.email ?? "", cc: c?.cc ?? "", subject: `${orderNames.length ? `Order ${orderNames.join(", ")}` : "Customer query"} - ${brand}`, bodyText: body };
  });
  return { ticket: { id: t.id, number: t.number, subject: t.subject }, brands };
}

/**
 * Raises a ticket to a supplier from a customer ticket: a second ticket (kind "supplier") linked to the first and to the same orders, whose
 * subject carries "[Supplier ticket #N]" so the supplier's reply, when the mailbox reads it, lands on it. The message is queued as an email
 * when email is on; otherwise it is only recorded. input = { brand, to, subject, bodyText }.
 */
export async function createSupplierTicket(db, enqueue, { shop, config, parentId, input, actor }) {
  const parent = await db.supportTicket.findFirst({ where: { shop, id: parentId } });
  if (!parent || parent.kind === "supplier") return { ok: false, error: "no_ticket" };
  const to = emailOf(input?.to);
  const subject = clip(input?.subject, MAX_SUBJECT).trim();
  const bodyText = clip(input?.bodyText, MAX_TEXT).trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return { ok: false, error: "bad_email" };
  if (!subject || !bodyText) return { ok: false, error: "bad_request" };
  const brand = clip(input?.brand, 120).trim();
  const now = new Date();
  const ticket = await db.supportTicket.create({
    data: {
      shop, mailboxId: parent.mailboxId, threadKey: `supplier-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, subject, customerEmail: to, customerName: brand,
      queue: parent.queue, department: parent.department, ownerId: actor?.id ?? null, ownerName: actor?.name ?? null, assignedBy: "manual", status: "pending",
      firstMessageAt: now, lastMessageAt: now, lastStaffAt: now, brands: brand ? [brand] : [], kind: "supplier", parentId: parent.id,
    },
  });
  const tagged = `[Supplier ticket #${ticket.number}] ${subject}`;
  await db.supportTicket.update({ where: { id: ticket.id }, data: { subject: tagged } });
  await db.supportMessage.create({ data: { shop, ticketId: ticket.id, direction: "out", fromAddr: "", toAddr: to, authorName: actor?.name ?? null, bodyText, sentAt: now } });
  for (const o of await db.supportTicketOrder.findMany({ where: { shop, ticketId: parent.id } })) {
    await db.supportTicketOrder.create({ data: { shop, ticketId: ticket.id, orderId: o.orderId, orderShop: o.orderShop, orderName: o.orderName, matchedBy: "supplier ticket" } });
  }
  const mailbox = await db.supportMailbox.findFirst({ where: { shop, id: parent.mailboxId }, select: { address: true } });
  let sent = false;
  if (config?.enabled && hasFromAddress(config)) {
    const html = `<p>${escHtml(bodyText).replace(/\n/g, "<br>")}</p>`;
    const cc = emailOf(input?.cc);
    const drafts = [to, ...(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cc) && cc !== to ? [cc] : [])].map((recipient) => ({
      shop, orderId: `support-supplier-${ticket.number}`, orderName: `Supplier ticket #${ticket.number}`, templateKey: "support.supplier", templateVersion: 0, kind: "support_supplier", recipient,
      from: mailFrom(config, "Customer Service CFS UK", mailbox?.address), replyTo: mailbox?.address ?? null, subject: tagged, html, status: "queued", actorId: actor?.id ?? null, actorName: actor?.name ?? null,
      dedupeKey: `support-supplier:${ticket.number}:${recipient.toLowerCase()}`,
    }));
    await enqueue(db, drafts);
    sent = true;
  }
  await event(db, shop, ticket.id, actor?.name, "created", `supplier ticket for ${brand || to}, raised from ticket #${parent.number}${sent ? "" : " (email is off: not sent)"}`);
  await event(db, shop, parent.id, actor?.name, "supplier", `supplier ticket #${ticket.number} to ${brand || to}`);
  await syncBrands(db, shop, parent.id);
  return { ok: true, id: ticket.id, number: ticket.number, sent };
}

export async function ticketsForOrder(db, shop, orderId) {
  const links = await db.supportTicketOrder.findMany({ where: { shop, orderId }, select: { ticketId: true } });
  if (!links.length) return [];
  const rows = await db.supportTicket.findMany({ where: { shop, id: { in: links.map((l) => l.ticketId) } }, orderBy: { lastMessageAt: "desc" } });
  const messages = await db.supportMessage.findMany({ where: { shop, ticketId: { in: rows.map((t) => t.id) } }, orderBy: { sentAt: "asc" }, take: 200 });
  const boxes = await db.supportMailbox.findMany({ where: { shop, id: { in: [...new Set(rows.map((t) => t.mailboxId))] } }, select: { id: true, address: true } });
  const addressOf = new Map(boxes.map((b) => [b.id, b.address]));
  return rows.map((t) => ({
    customerName: t.customerName ?? "", customerEmail: t.customerEmail, mailbox: addressOf.get(t.mailboxId) ?? null,
    id: t.id, number: t.number, subject: t.subject, status: t.status, department: t.department, ownerName: t.ownerName, priority: t.priority ?? "normal", overdue: t.kind === "supplier" ? false : isOverdue(t), kind: t.kind ?? "customer",
    messages: messages.filter((m) => m.ticketId === t.id).slice(-15).map((m) => ({ id: m.id, direction: m.direction, authorName: m.authorName, fromAddr: m.fromAddr, bodyText: m.bodyText, sentAt: m.sentAt })),
  }));
}

/**
 * A staff change to a ticket. change = { action: "status", status } | { action: "department", department } | { action: "owner", staffId } |
 * { action: "take" } | { action: "note", text } | { action: "link", orderName } | { action: "unlink", orderId }.
 * Returns { ok: true } or { ok: false, error }.
 */
export async function changeTicket(db, shop, id, change, actor) {
  const t = await db.supportTicket.findFirst({ where: { shop, id } });
  if (!t) return { ok: false, error: "no_ticket" };
  const who = actor?.name ?? "Staff";
  switch (change?.action) {
    case "status": {
      if (!isStatus(change.status)) return { ok: false, error: "bad_request" };
      if (change.status === t.status) return { ok: true };
      await db.supportTicket.update({ where: { id }, data: { status: change.status, resolvedAt: change.status === "resolved" || change.status === "closed" ? new Date() : null } });
      await event(db, shop, id, who, "status", `${t.status} to ${change.status}`);
      return { ok: true };
    }
    case "department": {
      const name = String(change.department ?? "").trim();
      if (name) {
        const d = await db.supportDepartment.findFirst({ where: { shop, name, active: true } });
        if (!d) return { ok: false, error: "no_department" };
      }
      await db.supportTicket.update({ where: { id }, data: { department: name || null } });
      await event(db, shop, id, who, "department", `${t.department ?? "none"} to ${name || "none"}`);
      return { ok: true };
    }
    case "owner":
    case "take": {
      const staffId = change.action === "take" ? actor?.id : change.staffId;
      if (!staffId) { await db.supportTicket.update({ where: { id }, data: { ownerId: null, ownerName: null, assignedBy: "manual" } }); await event(db, shop, id, who, "assigned", "unassigned"); return { ok: true }; }
      const person = change.action === "take" ? { staffId: actor.id, name: actor.name } : await db.staffMember.findFirst({ where: { shop, staffId }, select: { staffId: true, name: true } });
      if (!person) return { ok: false, error: "no_staff" };
      await db.supportTicket.update({ where: { id }, data: { ownerId: person.staffId, ownerName: person.name, assignedBy: "manual", ...(t.status === "new" ? { status: "open" } : {}) } });
      await event(db, shop, id, who, "assigned", person.name);
      return { ok: true };
    }
    case "priority": {
      const priority = change.priority === "high" ? "high" : change.priority === "normal" ? "normal" : null;
      if (!priority) return { ok: false, error: "bad_request" };
      if (priority !== t.priority) { await db.supportTicket.update({ where: { id }, data: { priority } }); await event(db, shop, id, who, "priority", `${t.priority} to ${priority}`); }
      return { ok: true };
    }
    case "note": {
      const text = clip(change.text, MAX_TEXT).trim();
      if (!text) return { ok: false, error: "bad_request" };
      await db.supportMessage.create({ data: { shop, ticketId: id, direction: "note", authorName: who, bodyText: text, sentAt: new Date() } });
      await db.supportTicket.update({ where: { id }, data: { lastMessageAt: new Date(), ...(t.status === "new" ? { status: "open" } : {}) } });
      await event(db, shop, id, who, "note");
      return { ok: true };
    }
    case "link": {
      const name = String(change.orderName ?? "").trim();
      const found = await matchOrders(db, shop, { text: /^\d+$/.test(name) ? `#${name}` : name, email: "" });
      if (!found.length) return { ok: false, error: "no_order" };
      const added = await linkOrders(db, shop, id, found.slice(0, 1).map((m) => ({ ...m, matchedBy: "manual" })));
      if (added) await event(db, shop, id, who, "linked", found[0].orderName);
      return { ok: true };
    }
    case "unlink": {
      const done = await db.supportTicketOrder.deleteMany({ where: { shop, ticketId: id, orderId: String(change.orderId ?? "") } });
      if (done.count) { await event(db, shop, id, who, "unlinked", String(change.orderId ?? "").split("/").pop()); await syncBrands(db, shop, id); }
      return { ok: true };
    }
    case "notTicket": {
      // This sender never writes to us as a customer: block it from now on and close its tickets that nobody has answered.
      const pattern = senderRulePattern(t.customerEmail);
      if (!pattern) return { ok: false, error: "bad_request" };
      const added = await addRule(db, shop, { kind: "sender", pattern, note: `Not a ticket (ticket #${t.number})` }, actor);
      if (!added.ok) return added;
      const mine = await db.supportTicket.findMany({ where: { shop, status: { in: ["new", "open", "pending"] }, mergedIntoId: null, kind: { not: "supplier" } }, select: { id: true, customerEmail: true, lastStaffAt: true } });
      const hit = mine.filter((x) => !x.lastStaffAt && (pattern.includes("@") ? x.customerEmail === pattern : x.customerEmail.endsWith(`@${pattern}`) || x.customerEmail.endsWith(`.${pattern}`)));
      if (!hit.some((x) => x.id === id)) hit.push({ id });
      for (const x of hit) {
        await db.supportTicket.update({ where: { id: x.id }, data: { status: "closed", resolvedAt: new Date() } });
        await event(db, shop, x.id, who, "status", `closed: ${pattern} is never a ticket`);
      }
      return { ok: true, closed: hit.length, pattern };
    }
    case "merge": {
      const number = Number(String(change.into ?? "").replace(/^#/, ""));
      if (!Number.isInteger(number) || number < 1) return { ok: false, error: "bad_request" };
      const target = await db.supportTicket.findFirst({ where: { shop, number } });
      if (!target) return { ok: false, error: "no_ticket" };
      if (target.id === t.id) return { ok: false, error: "same_ticket" };
      if (target.mergedIntoId || t.mergedIntoId) return { ok: false, error: "already_merged" };
      await db.supportMessage.updateMany({ where: { shop, ticketId: t.id }, data: { ticketId: target.id } });
      const have = new Set((await db.supportTicketOrder.findMany({ where: { shop, ticketId: target.id } })).map((o) => o.orderId));
      for (const o of await db.supportTicketOrder.findMany({ where: { shop, ticketId: t.id } })) {
        if (!have.has(o.orderId)) await db.supportTicketOrder.create({ data: { shop, ticketId: target.id, orderId: o.orderId, orderShop: o.orderShop, orderName: o.orderName, matchedBy: o.matchedBy } });
      }
      await db.supportTicketOrder.deleteMany({ where: { shop, ticketId: t.id } });
      await syncBrands(db, shop, target.id);
      const later = (a, b) => (a && b ? (a > b ? a : b) : a ?? b ?? null);
      const wasActive = ACTIVE.includes(t.status) && !ACTIVE.includes(target.status);
      await db.supportTicket.update({
        where: { id: target.id },
        data: {
          firstMessageAt: t.firstMessageAt < target.firstMessageAt ? t.firstMessageAt : target.firstMessageAt, lastMessageAt: later(t.lastMessageAt, target.lastMessageAt),
          lastCustomerAt: later(t.lastCustomerAt, target.lastCustomerAt), lastStaffAt: later(t.lastStaffAt, target.lastStaffAt),
          ...(wasActive ? { status: "open", resolvedAt: null } : {}),
        },
      });
      await db.supportTicket.update({ where: { id: t.id }, data: { mergedIntoId: target.id, status: "closed", resolvedAt: new Date() } });
      await event(db, shop, target.id, who, "merged", `ticket #${t.number} (${clip(t.subject, 80)}) joined this one`);
      await event(db, shop, t.id, who, "merged", `merged into ticket #${target.number}`);
      return { ok: true, number: target.number, id: target.id };
    }
    default:
      return { ok: false, error: "bad_request" };
  }
}

/** The mailboxes and departments for the settings page. */
export async function getSupportSettings(db, shop) {
  await ensureDefaults(db, shop);
  const [mailboxes, departments, staff, rules] = await Promise.all([
    db.supportMailbox.findMany({ where: { shop }, orderBy: { createdAt: "asc" } }), db.supportDepartment.findMany({ where: { shop }, orderBy: { name: "asc" } }), listPeople(db, shop),
    db.supportRule.findMany({ where: { shop }, orderBy: { createdAt: "asc" } }),
  ]);
  return {
    rules: rules.map((r) => ({ id: r.id, kind: r.kind, pattern: r.pattern, note: r.note })),
    mailboxes: mailboxes.map((m) => ({ id: m.id, address: m.address, name: m.name, queue: m.queue, defaultDepartment: m.defaultDepartment, connection: m.connection, active: m.active, lastPolledAt: m.lastPolledAt, teamName: m.teamName ?? "" })),
    departments: departments.map((d) => ({ id: d.id, name: d.name, queue: d.queue, keywords: d.keywords, staffIds: d.staffIds, active: d.active })),
    staff,
    alertTo: (await db.shopSetting.findFirst({ where: { shop }, select: { ticketAlertTo: true } }))?.ticketAlertTo ?? "",
    replyTemplates: readTemplates((await db.shopSetting.findFirst({ where: { shop }, select: { replyTemplates: true } }))?.replyTemplates),
    signature: await loadSignature(db, shop),
  };
}

export const MAX_TEMPLATES = 50;
/** The saved templates as [{ id, name, text }], dropping anything malformed. */
export function readTemplates(value) {
  if (!Array.isArray(value)) return [];
  return value.filter((t) => t && typeof t.name === "string" && typeof t.text === "string").map((t) => ({ id: String(t.id ?? ""), name: t.name, text: t.text }));
}

/** Saves the whole list of reply templates. list = [{ id?, name, text }]. A template needs a name and some text. */
export async function saveReplyTemplates(db, shop, list, actor) {
  if (!Array.isArray(list) || list.length > MAX_TEMPLATES) return { ok: false, error: "bad_request" };
  const clean = [];
  for (const t of list) {
    const name = clip(t?.name, 80).trim();
    const text = clip(t?.text, 5000).trim();
    if (!name && !text) continue;
    if (!name || !text) return { ok: false, error: "template_incomplete" };
    clean.push({ id: String(t?.id ?? "").slice(0, 40) || `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name, text });
  }
  const who = { updatedById: actor?.id ?? null, updatedByName: actor?.name ?? null };
  await db.shopSetting.upsert({ where: { shop }, create: { shop, replyTemplates: clean, ...who }, update: { replyTemplates: clean, ...who } });
  return { ok: true };
}

const KEYWORD_LIMIT = 40;
/** Save a department's keywords, staff and whether it is in use. change = { id, keywords: string[] | string, staffIds: string[], active }. */
export async function saveDepartment(db, shop, change) {
  const d = await db.supportDepartment.findFirst({ where: { shop, id: String(change?.id ?? "") } });
  if (!d) return { ok: false, error: "no_department" };
  const raw = Array.isArray(change.keywords) ? change.keywords : String(change.keywords ?? "").split(/[,\n]/);
  const keywords = [...new Set(raw.map((k) => String(k).trim().toLowerCase()).filter(Boolean).map((k) => k.slice(0, 40)))].slice(0, KEYWORD_LIMIT);
  const staffIds = [...new Set((change.staffIds ?? []).map(String))];
  const known = new Set((await db.staffMember.findMany({ where: { shop, staffId: { in: staffIds } }, select: { staffId: true } })).map((s) => s.staffId));
  // A new name renames the department everywhere it is used: its tickets and the mailboxes that default to it.
  const name = change.name === undefined ? d.name : clip(change.name, 60).trim();
  if (!name) return { ok: false, error: "bad_request" };
  if (name !== d.name) {
    if (await db.supportDepartment.findFirst({ where: { shop, name } })) return { ok: false, error: "name_taken" };
    await db.supportTicket.updateMany({ where: { shop, department: d.name }, data: { department: name } });
    await db.supportMailbox.updateMany({ where: { shop, defaultDepartment: d.name }, data: { defaultDepartment: name } });
  }
  await db.supportDepartment.update({ where: { id: d.id }, data: { name, keywords, staffIds: staffIds.filter((s) => known.has(s)), active: change.active !== false } });
  return { ok: true };
}

/** Save a mailbox's name, default department and whether it is read. */
export async function saveMailbox(db, shop, change) {
  const m = await db.supportMailbox.findFirst({ where: { shop, id: String(change?.id ?? "") } });
  if (!m) return { ok: false, error: "no_mailbox" };
  const name = clip(change.name, 80).trim() || m.name;
  const dept = String(change.defaultDepartment ?? "").trim();
  if (dept && !(await db.supportDepartment.findFirst({ where: { shop, name: dept } }))) return { ok: false, error: "no_department" };
  const teamName = change.teamName === undefined ? m.teamName ?? null : clip(change.teamName, 80).trim() || null;
  await db.supportMailbox.update({ where: { id: m.id }, data: { name, defaultDepartment: dept || null, active: change.active !== false, teamName } });
  return { ok: true };
}

/** Add a department. change = { name, queue: "support" | "sales" }. */
export async function addDepartment(db, shop, change) {
  const name = clip(change?.name, 60).trim();
  if (!name) return { ok: false, error: "bad_request" };
  if (await db.supportDepartment.findFirst({ where: { shop, name } })) return { ok: false, error: "name_taken" };
  await db.supportDepartment.create({ data: { shop, name, queue: change.queue === "sales" ? "sales" : "support", keywords: [], staffIds: [], active: true } });
  return { ok: true };
}

/** Add a mailbox. change = { address, name?, queue, defaultDepartment? }. Its mail is read once it is connected. */
export async function addMailbox(db, shop, change) {
  const address = emailOf(change?.address);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)) return { ok: false, error: "bad_email" };
  if (await db.supportMailbox.findFirst({ where: { shop, address } })) return { ok: false, error: "name_taken" };
  const dept = String(change.defaultDepartment ?? "").trim();
  if (dept && !(await db.supportDepartment.findFirst({ where: { shop, name: dept } }))) return { ok: false, error: "no_department" };
  await db.supportMailbox.create({ data: { shop, address, name: clip(change.name, 80).trim() || address, queue: change.queue === "sales" ? "sales" : "support", defaultDepartment: dept || null } });
  return { ok: true };
}

const RULE_LIMIT = 200;
/** Add a "never make a ticket from this" rule. change = { kind: "sender" | "subject", pattern, note? }. */
export async function addRule(db, shop, change, actor) {
  const kind = change?.kind === "subject" ? "subject" : change?.kind === "sender" ? "sender" : null;
  const pattern = kind ? cleanRulePattern(kind, change.pattern) : null;
  if (!kind || !pattern) return { ok: false, error: "bad_request" };
  if (kind === "sender" && !/^[^@\s]*@?[^@\s]+\.[^@\s]+$/.test(pattern)) return { ok: false, error: "bad_request" };
  if ((await db.supportRule.count({ where: { shop } })) >= RULE_LIMIT) return { ok: false, error: "too_many" };
  if (await db.supportRule.findFirst({ where: { shop, kind, pattern } })) return { ok: true };
  await db.supportRule.create({ data: { shop, kind, pattern, note: clip(change.note, 120), createdBy: actor?.name ?? null } });
  return { ok: true };
}

export async function removeRule(db, shop, id) {
  const done = await db.supportRule.deleteMany({ where: { shop, id: String(id ?? "") } });
  return done.count ? { ok: true } : { ok: false, error: "no_rule" };
}

const BULK_LIMIT = 100;
/** Gives several tickets to one person (or to nobody when staffId is empty). Returns { ok: true, changed }. */
/** Marks every ticked ticket's sender as "never a ticket" (see changeTicket notTicket). Returns { ok, closed, senders }. */
export async function bulkNotTicket(db, shop, ids, actor) {
  const list = [...new Set(Array.isArray(ids) ? ids.map(String) : [])].slice(0, 100);
  if (!list.length) return { ok: false, error: "bad_request" };
  let closed = 0;
  const senders = new Set();
  for (const id of list) {
    const r = await changeTicket(db, shop, id, { action: "notTicket" }, actor);
    if (r.ok) { closed += r.closed; senders.add(r.pattern); }
  }
  return { ok: true, closed, senders: senders.size };
}

export async function bulkAssign(db, shop, ids, staffId, actor) {
  const list = [...new Set((Array.isArray(ids) ? ids : []).map(String))].slice(0, BULK_LIMIT);
  if (!list.length) return { ok: false, error: "bad_request" };
  if (staffId && !(await db.staffMember.findFirst({ where: { shop, staffId: String(staffId) }, select: { staffId: true } }))) return { ok: false, error: "no_staff" };
  let changed = 0;
  for (const id of list) {
    const res = await changeTicket(db, shop, id, { action: "owner", staffId: staffId ? String(staffId) : "" }, actor);
    if (res.ok) changed += 1;
  }
  return { ok: true, changed };
}

const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const hoursSince = (d, now) => Math.floor((now - new Date(d).getTime()) / 3600000);

/** The admin's daily list: each staff member and their tickets unanswered for more than 24 hours. Returns null when nothing is overdue. */
export function overdueDigestHtml(tickets, now = Date.now()) {
  if (!tickets.length) return null;
  const byOwner = new Map();
  for (const t of tickets) {
    const key = t.ownerName ?? "Nobody (not assigned)";
    byOwner.set(key, [...(byOwner.get(key) ?? []), t]);
  }
  const blocks = [...byOwner.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([name, list]) =>
    `<h3 style="margin:16px 0 4px">${esc(name)}: ${list.length} ticket${list.length === 1 ? "" : "s"} unanswered for more than 24 hours</h3><ul>${list.map((t) => `<li>#${t.number} ${esc(t.subject)} (${esc(t.customerEmail)}), waiting ${hoursSince(t.lastCustomerAt, now)} hours</li>`).join("")}</ul>`).join("");
  return `<p>These support tickets have had no answer for more than 24 hours.</p>${blocks}`;
}

/** Queues the daily overdue email to the admin addresses; a repeat run on the same day queues nothing new. */
export async function queueOverdueDigest(db, enqueue, { shop, config, to = [], now = Date.now() }) {
  if (!config.enabled) return { ok: false, code: "email_off" };
  if (!to.length) return { ok: false, code: "no_recipients" };
  if (!hasFromAddress(config)) return { ok: false, code: "no_from_address" };
  const late = await overdueTickets(db, shop, now);
  const html = overdueDigestHtml(late, now);
  if (!html) return { ok: true, queued: 0, overdue: 0 };
  const day = new Date(now).toISOString().slice(0, 10);
  const drafts = to.map((recipient) => ({
    shop, orderId: "support-overdue", orderName: "Support tickets", templateKey: "support.overdue", templateVersion: 0, kind: "support_overdue", recipient,
    from: mailFrom(config, "Customer Service CFS UK", null), replyTo: null, subject: `Support tickets unanswered for more than 24 hours (${late.length})`, html, status: "queued", actorId: null, actorName: "Daily job",
    dedupeKey: `support-overdue:${day}:${recipient.toLowerCase()}`,
  }));
  const res = await enqueue(db, drafts);
  return { ok: true, queued: res.duplicate ? 0 : drafts.length, overdue: late.length };
}

/** Saves who is emailed the daily list of overdue tickets (addresses separated by commas). */
export async function saveTicketAlert(db, shop, text, actor, parse) {
  const parsed = parse(text);
  if (parsed.error) return { ok: false, error: "bad_email" };
  const value = parsed.list.length ? parsed.list.join(", ") : null;
  const who = { updatedById: actor?.id ?? null, updatedByName: actor?.name ?? null };
  await db.shopSetting.upsert({ where: { shop }, create: { shop, ticketAlertTo: value, ...who }, update: { ticketAlertTo: value, ...who } });
  return { ok: true };
}
