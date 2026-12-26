import { beforeEach, describe, expect, it } from "vitest";
import { fakeSupportDb } from "./fake-db.js";
import { addDepartment, addMailbox, addRule, changeTicket, createManualTicket, removeRule, ensureDefaults, getSupportSettings, getTicket, ingestMessage, noteOpened, saveReplyTemplates, listTickets, matchOrders, parseTicketParams, saveDepartment, saveMailbox, ticketsForOrder } from "./tickets.server.js";

const SHOP = "hub.myshopify.com";
const orders = [
  { orderId: "gid://shopify/Order/1", shop: SHOP, name: "#1052", site: "CFS", email: "sam@x.com", createdAt: new Date("2026-12-16") },
  { orderId: "gid://shopify/Order/2", shop: SHOP, name: "UD3304", site: "UD", email: "terhas@x.com", createdAt: new Date("2026-12-17") },
];
const staff = [{ shop: SHOP, staffId: "s1", name: "Ann" }, { shop: SHOP, staffId: "s2", name: "Bob" }];
let db;
let box;
const mail = (over = {}) => ({ mailboxId: box("customerservice@cfsonline.co.uk").id, threadKey: "t1", externalId: "m1", direction: "in", from: "Sam@X.com", fromName: "Sam", to: "customerservice@cfsonline.co.uk", subject: "Where is my delivery", bodyText: "Order #1052 has not arrived", sentAt: "2026-12-18T10:00:00Z", ...over });

beforeEach(async () => {
  db = fakeSupportDb({ orders, staff });
  await ensureDefaults(db, SHOP);
  box = (address) => db.supportMailbox.rows.find((m) => m.address === address);
});

describe("support tickets", () => {
  it("notes who opened a ticket, once per person per day", async () => {
    const r = await ingestMessage(db, SHOP, mail());
    const now = new Date();
    expect(await noteOpened(db, SHOP, r.ticketId, { name: "Ann" }, now)).toBe(true);
    expect(await noteOpened(db, SHOP, r.ticketId, { name: "Ann" }, now)).toBe(false);
    expect(await noteOpened(db, SHOP, r.ticketId, { name: "Bob" }, now)).toBe(true);
    expect(await noteOpened(db, SHOP, r.ticketId, null)).toBe(false);
    expect(await noteOpened(db, SHOP, r.ticketId, { name: "Ann" }, new Date(now.getTime() + 2 * 86400000))).toBe(true);
    expect(db.supportEvent.rows.filter((e) => e.kind === "opened").map((e) => e.actorName)).toEqual(["Ann", "Bob", "Ann"]);
  });

  it("starts a shop with the four mailboxes and the departments, once", async () => {
    await ensureDefaults(db, SHOP);
    expect(db.supportMailbox.rows.map((m) => m.address)).toEqual(["customerservice@cfsonline.co.uk", "deliveries@cfsonline.co.uk", "hello@cfsonline.co.uk", "accounts@cfsonline.co.uk"]);
    expect(db.supportDepartment.rows.map((d) => d.name)).toEqual(["Delivery", "Refund", "Returns", "Damages and service issues", "Accounts", "Trade", "Cancellation", "Sales"]);
  });

  it("turns a first email into a New ticket, sorted by keywords and linked to the order in it", async () => {
    const r = await ingestMessage(db, SHOP, mail());
    expect(r).toMatchObject({ ok: true, created: true });
    const t = db.supportTicket.rows[0];
    expect(t).toMatchObject({ status: "new", department: "Delivery", customerEmail: "sam@x.com", queue: "support" });
    expect(db.supportTicketOrder.rows.map((o) => [o.orderName, o.matchedBy])).toEqual([["#1052", "number"]]);
  });

  it("uses the mailbox's own department when one is set, and the mailbox's queue", async () => {
    await saveMailbox(db, SHOP, { id: box("deliveries@cfsonline.co.uk").id, name: "Deliveries", defaultDepartment: "Delivery", active: true });
    await saveMailbox(db, SHOP, { id: box("hello@cfsonline.co.uk").id, name: "Sales enquiries", defaultDepartment: "Sales", active: true });
    await ingestMessage(db, SHOP, mail({ mailboxId: box("deliveries@cfsonline.co.uk").id, threadKey: "d1", externalId: "d1", subject: "Hi", bodyText: "refund please" }));
    await ingestMessage(db, SHOP, mail({ mailboxId: box("hello@cfsonline.co.uk").id, threadKey: "h1", externalId: "h1", subject: "Do you have a sofa", bodyText: "price?" }));
    expect(db.supportTicket.rows.map((t) => [t.department, t.queue])).toEqual([["Delivery", "support"], ["Sales", "sales"]]);
  });

  it("gives a new ticket to the department person with the fewest active tickets", async () => {
    await saveDepartment(db, SHOP, { id: db.supportDepartment.rows[0].id, keywords: "delivery", staffIds: ["s1", "s2"] });
    await ingestMessage(db, SHOP, mail({ threadKey: "a", externalId: "a" }));
    await ingestMessage(db, SHOP, mail({ threadKey: "b", externalId: "b" }));
    await ingestMessage(db, SHOP, mail({ threadKey: "c", externalId: "c" }));
    expect(db.supportTicket.rows.map((t) => t.ownerName)).toEqual(["Ann", "Bob", "Ann"]);
  });

  it("gives the ticket to whoever has the fewest tickets still to do among all staff when its department has nobody ticked", async () => {
    for (const k of ["a", "b", "c"]) await ingestMessage(db, SHOP, mail({ threadKey: k, externalId: k }));
    expect(db.supportTicket.rows.map((t) => t.ownerName)).toEqual(["Ann", "Bob", "Ann"]);
    await changeTicket(db, SHOP, db.supportTicket.rows[0].id, { action: "status", status: "resolved" }, { name: "Ann" });
    await changeTicket(db, SHOP, db.supportTicket.rows[2].id, { action: "status", status: "closed" }, { name: "Ann" });
    await ingestMessage(db, SHOP, mail({ threadKey: "d", externalId: "d" }));
    expect(db.supportTicket.rows[3].ownerName).toBe("Ann");
  });

  it("adds a follow-up to the same ticket and owner, ignores the same message twice, and opens a resolved ticket again", async () => {
    await ingestMessage(db, SHOP, mail());
    const id = db.supportTicket.rows[0].id;
    expect(await ingestMessage(db, SHOP, mail())).toMatchObject({ duplicate: true });
    await changeTicket(db, SHOP, id, { action: "status", status: "resolved" }, { name: "Ann" });
    await ingestMessage(db, SHOP, mail({ externalId: "m2", bodyText: "still nothing", sentAt: "2026-12-19T09:00:00Z" }));
    expect(db.supportTicket.rows).toHaveLength(1);
    expect(db.supportMessage.rows).toHaveLength(2);
    expect(db.supportTicket.rows[0]).toMatchObject({ status: "open", resolvedAt: null });
    expect(db.supportEvent.rows.map((e) => e.kind)).toContain("reopened");
  });

  it("marks a ticket Pending when the team replies, and skips our own and no-reply senders", async () => {
    await ingestMessage(db, SHOP, mail());
    await ingestMessage(db, SHOP, mail({ direction: "out", externalId: "o1", from: "customerservice@cfsonline.co.uk", to: "sam@x.com", bodyText: "on its way" }));
    expect(db.supportTicket.rows[0].status).toBe("pending");
    expect(await ingestMessage(db, SHOP, mail({ threadKey: "z", externalId: "z", from: "no-reply@shop.com" }))).toMatchObject({ skipped: "automatic_sender" });
    expect(await ingestMessage(db, SHOP, mail({ threadKey: "y", externalId: "y", from: "hello@cfsonline.co.uk" }))).toMatchObject({ skipped: "automatic_sender" });
    expect(db.supportTicket.rows).toHaveLength(1);
  });

  it("finds orders by prefixed number, by hash number and by the customer's email, never mixing sites", async () => {
    const m = await matchOrders(db, SHOP, { text: "re UD3304 and #1052", email: "" });
    expect(m.map((o) => o.orderName)).toEqual(["UD3304", "#1052"]);
    expect((await matchOrders(db, SHOP, { text: "UD1052", email: "" })).map((o) => o.orderName)).toEqual([]);
    expect((await matchOrders(db, SHOP, { text: "CFS1052", email: "" })).map((o) => o.orderName)).toEqual(["#1052"]);
    expect((await matchOrders(db, SHOP, { text: "no number", email: "TERHAS@x.com" })).map((o) => [o.orderName, o.matchedBy])).toEqual([["UD3304", "email"]]);
  });

  it("saves ready-made replies and returns them with the settings", async () => {
    expect(await saveReplyTemplates(db, SHOP, [{ name: "Delivery date", text: "Hi {name}, your order {order} is booked." }, { name: "", text: "" }], { id: "s1", name: "Ann" })).toEqual({ ok: true });
    const s = await getSupportSettings(db, SHOP);
    expect(s.replyTemplates).toHaveLength(1);
    expect(s.replyTemplates[0]).toMatchObject({ name: "Delivery date", text: "Hi {name}, your order {order} is booked." });
    expect(s.replyTemplates[0].id).toBeTruthy();
    expect(await saveReplyTemplates(db, SHOP, [{ name: "No text", text: "" }])).toEqual({ ok: false, error: "template_incomplete" });
    expect(await saveReplyTemplates(db, SHOP, "x")).toEqual({ ok: false, error: "bad_request" });
  });

  it("searches every ticket whatever the tab: supplier and closed ones too", async () => {
    await ingestMessage(db, SHOP, mail({ threadKey: "a", externalId: "a", subject: "Order 1052 late" }));
    await ingestMessage(db, SHOP, mail({ threadKey: "b", externalId: "b", from: "joe@y.com", subject: "Order 1052 refund" }));
    const [t1, t2] = db.supportTicket.rows;
    t1.kind = "supplier";
    t2.status = "closed";
    const p = (o) => ({ ...parseTicketParams(new URLSearchParams()), ...o });
    expect((await listTickets(db, SHOP, p({}), { id: "s1" })).total).toBe(0);
    expect((await listTickets(db, SHOP, p({ q: "1052" }), { id: "s1" })).total).toBe(2);
    expect((await listTickets(db, SHOP, p({ q: "1052", tab: "supplier" }), { id: "s1" })).total).toBe(2);
  });

  it("lists tickets by tab with counts, mine and unassigned, and searches by number, subject and email", async () => {
    await ingestMessage(db, SHOP, mail({ threadKey: "a", externalId: "a" }));
    await ingestMessage(db, SHOP, mail({ threadKey: "b", externalId: "b", from: "joe@y.com", subject: "Refund please", bodyText: "money back" }));
    const [t1, t2] = db.supportTicket.rows;
    await changeTicket(db, SHOP, t1.id, { action: "take" }, { id: "s1", name: "Ann" });
    await changeTicket(db, SHOP, t2.id, { action: "owner", staffId: "" }, { id: "s1", name: "Ann" });
    const p = (o) => ({ ...parseTicketParams(new URLSearchParams()), ...o });
    const all = await listTickets(db, SHOP, p({}), { id: "s1" });
    expect(all.total).toBe(2);
    expect(all.counts).toMatchObject({ all: 2, active: 2, open: 1, new: 1, mine: 1, unassigned: 1 });
    expect((await listTickets(db, SHOP, p({ tab: "mine" }), { id: "s1" })).rows.map((r) => r.number)).toEqual([t1.number]);
    expect((await listTickets(db, SHOP, p({ tab: "unassigned" }), { id: "s1" })).total).toBe(1);
    expect((await listTickets(db, SHOP, p({ q: "joe@y" }), { id: "s1" })).total).toBe(1);
    expect((await listTickets(db, SHOP, p({ q: `#${t1.number}` }), { id: "s1" })).total).toBe(1);
    expect((await listTickets(db, SHOP, p({ department: "Refund" }), { id: "s1" })).total).toBe(1);
  });

  it("changes status, department and owner, adds notes, links and unlinks orders, and records each change", async () => {
    await ingestMessage(db, SHOP, mail({ bodyText: "no order here", subject: "Hello", from: "unknown@z.com" }));
    const id = db.supportTicket.rows[0].id;
    const ann = { id: "s1", name: "Ann" };
    expect(await changeTicket(db, SHOP, id, { action: "status", status: "bogus" }, ann)).toEqual({ ok: false, error: "bad_request" });
    expect(await changeTicket(db, SHOP, id, { action: "department", department: "Nope" }, ann)).toEqual({ ok: false, error: "no_department" });
    await changeTicket(db, SHOP, id, { action: "department", department: "Refund" }, ann);
    await changeTicket(db, SHOP, id, { action: "owner", staffId: "s2" }, ann);
    await changeTicket(db, SHOP, id, { action: "note", text: "Called, no answer" }, ann);
    await changeTicket(db, SHOP, id, { action: "link", orderName: "1052" }, ann);
    await changeTicket(db, SHOP, id, { action: "status", status: "closed" }, ann);
    expect(db.supportTicket.rows[0]).toMatchObject({ department: "Refund", ownerName: "Bob", status: "closed" });
    const t = await getTicket(db, SHOP, id);
    expect(t.messages.map((m) => m.direction)).toEqual(["in", "note"]);
    expect(t.orders).toHaveLength(1);
    expect((await ticketsForOrder(db, SHOP, "gid://shopify/Order/1")).map((x) => x.id)).toEqual([id]);
    await changeTicket(db, SHOP, id, { action: "unlink", orderId: "gid://shopify/Order/1" }, ann);
    expect(await ticketsForOrder(db, SHOP, "gid://shopify/Order/1")).toEqual([]);
    expect(t.events.map((e) => e.kind)).toEqual(expect.arrayContaining(["created", "department", "assigned", "note", "linked", "status"]));
    expect(await changeTicket(db, SHOP, "missing", { action: "take" }, ann)).toEqual({ ok: false, error: "no_ticket" });
  });

  it("logs a ticket by hand and refuses a bad address or an empty message", async () => {
    const ok = await createManualTicket(db, SHOP, { mailboxId: box("hello@cfsonline.co.uk").id, customerEmail: "Phone@x.com", customerName: "Pat", subject: "Phone enquiry", bodyText: "wants a table" }, { name: "Ann" });
    expect(ok).toMatchObject({ ok: true, created: true });
    expect(db.supportTicket.rows[0]).toMatchObject({ customerEmail: "phone@x.com", queue: "sales" });
    expect(await createManualTicket(db, SHOP, { mailboxId: box("hello@cfsonline.co.uk").id, customerEmail: "bad", subject: "x", bodyText: "y" }, null)).toEqual({ ok: false, error: "bad_email" });
    expect(await createManualTicket(db, SHOP, { mailboxId: box("hello@cfsonline.co.uk").id, customerEmail: "a@b.co", subject: " ", bodyText: "y" }, null)).toEqual({ ok: false, error: "bad_request" });
  });

  it("saves department staff and keywords and a mailbox's default department", async () => {
    const s = await getSupportSettings(db, SHOP);
    const delivery = s.departments.find((d) => d.name === "Delivery");
    expect(await saveDepartment(db, SHOP, { id: delivery.id, keywords: "Courier, DRIVER,courier", staffIds: ["s1", "ghost"] })).toEqual({ ok: true });
    expect(db.supportDepartment.rows.find((d) => d.name === "Delivery")).toMatchObject({ keywords: ["courier", "driver"], staffIds: ["s1"] });
    expect(await saveMailbox(db, SHOP, { id: s.mailboxes[0].id, defaultDepartment: "Refund", active: true })).toEqual({ ok: true });
    expect(await saveMailbox(db, SHOP, { id: s.mailboxes[0].id, defaultDepartment: "Nope" })).toEqual({ ok: false, error: "no_department" });
    expect(await saveDepartment(db, SHOP, { id: "x" })).toEqual({ ok: false, error: "no_department" });
  });

  it("skips mail a rule blocks, and bulk mail, but keeps taking everyone else", async () => {
    expect(await addRule(db, SHOP, { kind: "sender", pattern: "@Supplier.com", note: "supplier" }, { name: "Ann" })).toEqual({ ok: true });
    expect(await addRule(db, SHOP, { kind: "sender", pattern: "supplier.com" }, null)).toEqual({ ok: true });
    expect(await addRule(db, SHOP, { kind: "subject", pattern: "Newsletter" }, null)).toEqual({ ok: true });
    expect(db.supportRule.rows).toHaveLength(2);
    expect(await ingestMessage(db, SHOP, mail({ threadKey: "s", externalId: "s", from: "sales@supplier.com" }))).toMatchObject({ skipped: "blocked_by_rule" });
    expect(await ingestMessage(db, SHOP, mail({ threadKey: "n", externalId: "n", subject: "Our NEWSLETTER" }))).toMatchObject({ skipped: "blocked_by_rule" });
    expect(await ingestMessage(db, SHOP, mail({ threadKey: "b", externalId: "b", isBulk: true }))).toMatchObject({ skipped: "bulk_mail" });
    expect(db.supportTicket.rows).toHaveLength(0);
    expect(await ingestMessage(db, SHOP, mail({ threadKey: "ok", externalId: "ok" }))).toMatchObject({ created: true });
    expect(await removeRule(db, SHOP, db.supportRule.rows[0].id)).toEqual({ ok: true });
    expect(await removeRule(db, SHOP, "nope")).toEqual({ ok: false, error: "no_rule" });
  });

  it("refuses rules that are empty or not an address or domain", async () => {
    expect(await addRule(db, SHOP, { kind: "sender", pattern: "not an address" }, null)).toEqual({ ok: false, error: "bad_request" });
    expect(await addRule(db, SHOP, { kind: "subject", pattern: " " }, null)).toEqual({ ok: false, error: "bad_request" });
    expect(await addRule(db, SHOP, { kind: "other", pattern: "x.com" }, null)).toEqual({ ok: false, error: "bad_request" });
  });

  it("adds a mailbox and a department, refusing duplicates and bad input", async () => {
    expect(await addDepartment(db, SHOP, { name: " Warranty ", queue: "support" })).toEqual({ ok: true });
    expect(await addDepartment(db, SHOP, { name: "Warranty" })).toEqual({ ok: false, error: "name_taken" });
    expect(await addDepartment(db, SHOP, { name: "  " })).toEqual({ ok: false, error: "bad_request" });
    expect(await addMailbox(db, SHOP, { address: "Returns@CFSonline.co.uk", name: "", queue: "support", defaultDepartment: "Warranty" })).toEqual({ ok: true });
    expect(db.supportMailbox.rows.at(-1)).toMatchObject({ address: "returns@cfsonline.co.uk", name: "returns@cfsonline.co.uk", defaultDepartment: "Warranty" });
    expect(await addMailbox(db, SHOP, { address: "returns@cfsonline.co.uk" })).toEqual({ ok: false, error: "name_taken" });
    expect(await addMailbox(db, SHOP, { address: "nope" })).toEqual({ ok: false, error: "bad_email" });
    expect(await addMailbox(db, SHOP, { address: "a@b.co", defaultDepartment: "Nothing" })).toEqual({ ok: false, error: "no_department" });
  });

  it("renaming a department renames it on its tickets and the mailboxes that default to it", async () => {
    await saveMailbox(db, SHOP, { id: box("deliveries@cfsonline.co.uk").id, name: "Deliveries", defaultDepartment: "Delivery", active: true });
    await ingestMessage(db, SHOP, mail({ threadKey: "d", externalId: "d", subject: "Where is my delivery", bodyText: "delivery date" }));
    const d = db.supportDepartment.rows.find((x) => x.name === "Delivery");
    expect(await saveDepartment(db, SHOP, { id: d.id, name: "Deliveries", keywords: "delivery", staffIds: [], active: true })).toEqual({ ok: true });
    expect(db.supportTicket.rows[0].department).toBe("Deliveries");
    expect(box("deliveries@cfsonline.co.uk").defaultDepartment).toBe("Deliveries");
    expect(await saveDepartment(db, SHOP, { id: d.id, name: "Refund", keywords: "", staffIds: [], active: true })).toEqual({ ok: false, error: "name_taken" });
  });

  it("merges a ticket into another: messages and orders move, the first is closed and hidden, later mail on its thread joins the other", async () => {
    const a = (await ingestMessage(db, SHOP, mail({ threadKey: "a", externalId: "a1", subject: "Table", bodyText: "order UD3304", sentAt: "2026-12-10T09:00:00Z" }))).ticketId;
    const b = (await ingestMessage(db, SHOP, mail({ threadKey: "b", externalId: "b1", subject: "Table again", bodyText: "#1052", sentAt: "2026-12-11T09:00:00Z" }))).ticketId;
    const tb = db.supportTicket.rows.find((t) => t.id === b);
    const ta = db.supportTicket.rows.find((t) => t.id === a);
    expect(await changeTicket(db, SHOP, b, { action: "merge", into: "#999" }, { name: "Ann" })).toEqual({ ok: false, error: "no_ticket" });
    expect(await changeTicket(db, SHOP, b, { action: "merge", into: String(tb.number) }, { name: "Ann" })).toEqual({ ok: false, error: "same_ticket" });
    expect(await changeTicket(db, SHOP, b, { action: "merge", into: `#${ta.number}` }, { name: "Ann" })).toMatchObject({ ok: true, number: ta.number });
    expect(db.supportMessage.rows.filter((m) => m.ticketId === a)).toHaveLength(2);
    expect(db.supportTicketOrder.rows.filter((o) => o.ticketId === a).map((o) => o.orderName).sort()).toEqual(["#1052", "UD3304"]);
    expect(db.supportTicketOrder.rows.filter((o) => o.ticketId === b)).toHaveLength(0);
    expect(tb).toMatchObject({ status: "closed", mergedIntoId: a });
    expect(ta.lastMessageAt.toISOString()).toBe("2026-12-11T09:00:00.000Z");
    expect((await listTickets(db, SHOP, parseTicketParams(new URLSearchParams("tab=all")), null)).rows.map((r) => r.id)).toEqual([a]);
    expect((await getTicket(db, SHOP, b)).ticket.mergedInto).toEqual({ id: a, number: ta.number });
    expect(await changeTicket(db, SHOP, a, { action: "merge", into: String(tb.number) }, { name: "Ann" })).toEqual({ ok: false, error: "already_merged" });
    const later = await ingestMessage(db, SHOP, mail({ threadKey: "b", externalId: "b2" }));
    expect(later).toMatchObject({ ok: true, created: false, ticketId: a });
    expect(db.supportTicket.rows).toHaveLength(2);
  });
});
