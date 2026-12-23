import { beforeEach, describe, expect, it } from "vitest";
import { fakeSupportDb } from "./fake-db.js";
import { createSupplierTicket, ensureDefaults, getTicket, ingestMessage, listTickets, overdueTickets, parseTicketParams, supplierTicketDraft, ticketsForOrder } from "./tickets.server.js";

const SHOP = "hub.myshopify.com";
const orders = [{ orderId: "gid://shopify/Order/1", shop: SHOP, name: "CFS1052", site: "CFS", email: "sam@x.com", postcode: "SW1A 1AA", brands: ["Humz"], createdAt: new Date("2026-12-16") }];
const lines = [{ shop: SHOP, orderId: "gid://shopify/Order/1", vendor: "Humz", title: "Oval table", variantTitle: "White", quantity: 2 }];
const staff = [{ shop: SHOP, staffId: "s1", name: "Ann" }];
const actor = { id: "s1", name: "Ann" };
const on = { enabled: true, fromAddress: "cs@cfsonline.co.uk" };
let db;
let parent;
let sent;
const enqueue = async (_db, drafts) => { sent.push(...drafts); return { rows: drafts, duplicate: false }; };

beforeEach(async () => {
  sent = [];
  db = fakeSupportDb({ orders, lines, staff, suppliers: [{ shop: SHOP, brand: "Humz", email: "orders@humz.co.uk", cc: "" }] });
  await ensureDefaults(db, SHOP);
  const box = db.supportMailbox.rows.find((m) => m.address === "customerservice@cfsonline.co.uk");
  const r = await ingestMessage(db, SHOP, { mailboxId: box.id, threadKey: "t1", externalId: "m1", direction: "in", from: "sam@x.com", to: box.address, subject: "Damaged table order 1052", bodyText: "It arrived broken", sentAt: "2026-12-10T09:00:00Z" });
  parent = r.ticketId;
});

describe("supplier tickets", () => {
  it("offers the brands of the linked orders with the supplier address and a template", async () => {
    const d = await supplierTicketDraft(db, SHOP, parent, actor);
    expect(d.brands).toHaveLength(1);
    expect(d.brands[0]).toMatchObject({ brand: "Humz", email: "orders@humz.co.uk" });
    expect(d.brands[0].bodyText).toContain("2 x Oval table (White), order CFS1052");
    expect(d.brands[0].bodyText).toContain("Ann");
  });

  it("creates a linked supplier ticket, copies the orders, queues the email and keeps it out of the customer lists", async () => {
    const res = await createSupplierTicket(db, enqueue, { shop: SHOP, config: on, parentId: parent, input: { brand: "Humz", to: "orders@humz.co.uk", subject: "Order CFS1052 - Humz", bodyText: "Please look" }, actor });
    expect(res).toMatchObject({ ok: true, sent: true });
    const t = db.supportTicket.rows.find((x) => x.id === res.id);
    expect(t).toMatchObject({ kind: "supplier", parentId: parent, status: "pending", ownerId: "s1" });
    expect(t.subject).toBe(`[Supplier ticket #${res.number}] Order CFS1052 - Humz`);
    expect(sent[0]).toMatchObject({ recipient: "orders@humz.co.uk", subject: t.subject, replyTo: "customerservice@cfsonline.co.uk" });
    expect((await ticketsForOrder(db, SHOP, "gid://shopify/Order/1")).map((x) => x.kind).sort()).toEqual(["customer", "supplier"]);
    const list = await listTickets(db, SHOP, parseTicketParams(new URLSearchParams("tab=all")), actor, { manager: true });
    expect(list.rows.map((r) => r.id)).toEqual([parent]);
    const sup = await listTickets(db, SHOP, parseTicketParams(new URLSearchParams("tab=supplier")), actor, { manager: true });
    expect(sup.rows.map((r) => r.id)).toEqual([res.id]);
    expect(sup.counts.supplier).toBe(1);
    const detail = await getTicket(db, SHOP, parent);
    expect(detail.related.suppliers[0]).toMatchObject({ number: res.number, brand: "Humz" });
    expect((await getTicket(db, SHOP, res.id)).related.parent.id).toBe(parent);
  });

  it("records the ticket but sends nothing when email is off, and refuses a bad address", async () => {
    const off = await createSupplierTicket(db, enqueue, { shop: SHOP, config: { enabled: false }, parentId: parent, input: { brand: "Humz", to: "orders@humz.co.uk", subject: "S", bodyText: "B" }, actor });
    expect(off).toMatchObject({ ok: true, sent: false });
    expect(sent).toHaveLength(0);
    expect(await createSupplierTicket(db, enqueue, { shop: SHOP, config: on, parentId: parent, input: { to: "nope", subject: "S", bodyText: "B" }, actor })).toEqual({ ok: false, error: "bad_email" });
    expect(await createSupplierTicket(db, enqueue, { shop: SHOP, config: on, parentId: "missing", input: { to: "a@b.co", subject: "S", bodyText: "B" }, actor })).toEqual({ ok: false, error: "no_ticket" });
  });

  it("puts a supplier's reply with its ticket number on that ticket, and still skips other supplier mail", async () => {
    const res = await createSupplierTicket(db, enqueue, { shop: SHOP, config: on, parentId: parent, input: { brand: "Humz", to: "orders@humz.co.uk", subject: "S", bodyText: "B" }, actor });
    const box = db.supportMailbox.rows[0];
    const reply = await ingestMessage(db, SHOP, { mailboxId: box.id, threadKey: "x", externalId: "r1", direction: "in", from: "orders@humz.co.uk", to: box.address, subject: `Re: [Supplier ticket #${res.number}] S`, bodyText: "We will send a part", sentAt: "2026-12-11T09:00:00Z" });
    expect(reply).toMatchObject({ ok: true, ticketId: res.id });
    expect(db.supportTicket.rows.find((t) => t.id === res.id).status).toBe("open");
    expect(db.supportMessage.rows.filter((m) => m.ticketId === res.id)).toHaveLength(2);
    expect((await overdueTickets(db, SHOP, Date.parse("2026-12-20T00:00:00Z"))).some((t) => t.id === res.id)).toBe(false);
    expect(await ingestMessage(db, SHOP, { mailboxId: box.id, threadKey: "y", externalId: "r2", direction: "in", from: "orders@humz.co.uk", to: box.address, subject: "Price list", bodyText: "x" })).toEqual({ ok: true, skipped: "supplier_sender" });
  });

  it("keeps supplier mail that names one of our orders as a supplier ticket, and skips stock sheets", async () => {
    db.order.rows.push({ orderId: "gid://shopify/Order/9", shop: SHOP, name: "#2200", site: "CFS", email: "orders@humz.co.uk", brands: ["Humz"], createdAt: new Date("2026-12-16") });
    const box = db.supportMailbox.rows[0];
    const mail = (o) => ({ mailboxId: box.id, direction: "in", from: "orders@humz.co.uk", fromName: "Humz", to: box.address, sentAt: "2026-12-11T09:00:00Z", ...o });
    const hit = await ingestMessage(db, SHOP, mail({ threadKey: "s1", externalId: "s1", subject: "Delivery: Order no 2200", bodyText: "We can send on Friday" }));
    expect(hit).toMatchObject({ ok: true, created: true });
    const t = db.supportTicket.rows.find((x) => x.id === hit.ticketId);
    expect(t).toMatchObject({ kind: "supplier", ownerId: null, department: null, customerEmail: "orders@humz.co.uk" });
    expect(db.supportTicketOrder.rows.some((r) => r.ticketId === t.id && r.orderName === "#2200")).toBe(true);
    const more = await ingestMessage(db, SHOP, mail({ threadKey: "s1", externalId: "s2", subject: "Re: Delivery: Order no 2200", bodyText: "Confirmed" }));
    expect(more).toMatchObject({ ok: true, ticketId: t.id, created: false });
    expect(await ingestMessage(db, SHOP, mail({ threadKey: "s3", externalId: "s3", subject: "Stock sheet January", bodyText: "attached" }))).toEqual({ ok: true, skipped: "supplier_sender" });
    const list = await listTickets(db, SHOP, parseTicketParams(new URLSearchParams("tab=supplier")), actor, { manager: true });
    expect(list.rows.map((r) => r.id)).toContain(t.id);
  });
});


import { isBrandSender, isNotCustomerSubject, senderRulePattern } from "./support-rules.js";
import { bulkNotTicket } from "./tickets.server.js";

describe("mail that is not a customer", () => {
  it("knows stock lists and supplier brands by subject, name and domain", () => {
    expect(isNotCustomerSubject("Stock List Export (inc. 0)")).toBe(true);
    expect(isNotCustomerSubject("Kyoto Stock List 21.12.26")).toBe(true);
    expect(isNotCustomerSubject("Where is my order 1052")).toBe(false);
    const brands = [{ brand: "Maze Rattan" }, { brand: "Furniture To Go" }, { brand: "Hum" }];
    expect(isBrandSender("Maze Rattan", "stocklist@mazerattan.com", brands)).toBe(true);
    expect(isBrandSender("Furniture To Go - Customer Service Team", "info@furniture-to-go.co.uk", brands)).toBe(true);
    expect(isBrandSender("Sam Lee", "sam@gmail.com", brands)).toBe(false);
    expect(isBrandSender("Hum Bug", "hum@hum.co.uk", brands)).toBe(false);
    expect(senderRulePattern("x@mazerattan.com")).toBe("mazerattan.com");
    expect(senderRulePattern("x@gmail.com")).toBe("x@gmail.com");
  });
  it("skips stock lists and brand senders at intake, and blocks a sender with Not a ticket", async () => {
    db.supplierContact.rows.push({ shop: SHOP, brand: "Maze Rattan", email: "orders@mazerattan.com", cc: "" });
    const box = db.supportMailbox.rows[0];
    const mail = (o) => ({ mailboxId: box.id, direction: "in", to: box.address, sentAt: "2026-12-11T09:00:00Z", ...o });
    expect(await ingestMessage(db, SHOP, mail({ threadKey: "a", externalId: "a", from: "sam@x.com", subject: "Stock List Export", bodyText: "x" }))).toEqual({ ok: true, skipped: "not_customer_mail" });
    expect(await ingestMessage(db, SHOP, mail({ threadKey: "b", externalId: "b", from: "stocklist@mazerattan.com", fromName: "Maze Rattan", subject: "Order breakdown", bodyText: "see attached" }))).toEqual({ ok: true, skipped: "supplier_sender" });
    const a = await ingestMessage(db, SHOP, mail({ threadKey: "c", externalId: "c", from: "news@shop.com", subject: "Spring offers", bodyText: "x" }));
    const b = await ingestMessage(db, SHOP, mail({ threadKey: "d", externalId: "d", from: "deals@shop.com", subject: "More offers", bodyText: "y" }));
    expect(await bulkNotTicket(db, SHOP, [a.ticketId], actor)).toEqual({ ok: true, closed: 2, senders: 1 });
    expect(db.supportTicket.rows.find((t) => t.id === b.ticketId).status).toBe("closed");
    expect(db.supportRule.rows[0]).toMatchObject({ kind: "sender", pattern: "shop.com" });
    expect(await ingestMessage(db, SHOP, mail({ threadKey: "e", externalId: "e", from: "x@shop.com", subject: "Again", bodyText: "z" }))).toEqual({ ok: true, skipped: "blocked_by_rule" });
  });
});

describe("tickets per person", () => {
  it("counts open tickets and flagged tickets for each person, with an Unassigned pill", async () => {
    const r = await listTickets(db, SHOP, parseTicketParams(new URLSearchParams("")), actor, { manager: true });
    expect(r.people.at(-1)).toMatchObject({ staffId: null, name: "Unassigned" });
    expect(r.people.every((p) => Number.isInteger(p.open) && Number.isInteger(p.flagged))).toBe(true);
  });
});
