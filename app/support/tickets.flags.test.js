import { beforeEach, describe, expect, it } from "vitest";
import { fakeSupportDb } from "./fake-db.js";
import { isOverdue, isSupplierSender, plainPostcode, postcodesIn } from "./support-rules.js";
import { bulkAssign, changeTicket, ensureDefaults, getTicket, ingestMessage, listTickets, matchOrders, overdueDigestHtml, overdueTickets, parseTicketParams, queueOverdueDigest } from "./tickets.server.js";

const SHOP = "hub.myshopify.com";
const orders = [
  { orderId: "gid://shopify/Order/1", shop: SHOP, name: "#1052", site: "CFS", email: "sam@x.com", postcode: "SW1A 1AA", brands: ["Humz"], createdAt: new Date("2026-12-16") },
  { orderId: "gid://shopify/Order/2", shop: SHOP, name: "UD3304", site: "UD", email: "sam@x.com", postcode: "M1 1AE", brands: ["Urban Deco", "Humz"], createdAt: new Date("2026-12-17") },
  { orderId: "gid://shopify/Order/3", shop: SHOP, name: "UD3305", site: "UD", email: "other@x.com", postcode: "M1 1AE", brands: ["Humz"], createdAt: new Date("2026-12-17") },
];
const staff = [{ shop: SHOP, staffId: "s1", name: "Ann" }, { shop: SHOP, staffId: "s2", name: "Bob" }];
let db;
let box;
const mail = (over = {}) => ({ mailboxId: box("customerservice@cfsonline.co.uk").id, threadKey: "t1", externalId: "m1", direction: "in", from: "sam@x.com", fromName: "Sam", to: "customerservice@cfsonline.co.uk", subject: "Hello", bodyText: "text", sentAt: "2026-12-10T09:00:00Z", ...over });
const p = (q) => parseTicketParams(new URLSearchParams(q));

beforeEach(async () => {
  db = fakeSupportDb({ orders, staff, suppliers: [{ shop: SHOP, brand: "Humz", email: "orders@humz.co.uk", cc: "sales@bigsupplier.com" }] });
  await ensureDefaults(db, SHOP);
  box = (a) => db.supportMailbox.rows.find((m) => m.address === a);
});

describe("rules", () => {
  it("finds postcodes in a text without a space and never an order number as one", () => {
    expect(postcodesIn("I live at sw1a 1aa and also M1 1AE, ref 3304")).toEqual(["SW1A1AA", "M11AE"]);
    expect(plainPostcode(" m1 1ae ")).toBe("M11AE");
  });
  it("knows a supplier by address or by business domain, but never by a free mail domain", () => {
    const c = [{ email: "orders@humz.co.uk", cc: "x@gmail.com" }];
    expect(isSupplierSender("Orders@Humz.co.uk", c)).toBe(true);
    expect(isSupplierSender("accounts@humz.co.uk", c)).toBe(true);
    expect(isSupplierSender("someone@gmail.com", c)).toBe(false);
    expect(isSupplierSender("x@gmail.com", c)).toBe(true);
  });
  it("is overdue only when the customer has waited over 24 hours and nobody answered since", () => {
    const now = Date.parse("2026-12-12T12:00:00Z");
    const t = { status: "open", lastCustomerAt: "2026-12-11T10:00:00Z", lastStaffAt: null };
    expect(isOverdue(t, now)).toBe(true);
    expect(isOverdue({ ...t, lastStaffAt: "2026-12-11T11:00:00Z" }, now)).toBe(false);
    expect(isOverdue({ ...t, lastCustomerAt: "2026-12-12T00:00:00Z" }, now)).toBe(false);
    expect(isOverdue({ ...t, status: "resolved" }, now)).toBe(false);
  });
});

describe("matching an order", () => {
  it("uses the postcode only to narrow the customer's own orders, never on its own", async () => {
    expect((await matchOrders(db, SHOP, { text: "my postcode is M1 1AE", email: "sam@x.com" })).map((m) => [m.orderName, m.matchedBy])).toEqual([["UD3304", "email+postcode"]]);
    expect((await matchOrders(db, SHOP, { text: "hello", email: "sam@x.com" })).map((m) => m.orderName).sort()).toEqual(["#1052", "UD3304"]);
    expect(await matchOrders(db, SHOP, { text: "postcode M1 1AE", email: "nobody@x.com" })).toEqual([]);
    expect((await matchOrders(db, SHOP, { text: "postcode ZZ9 9ZZ", email: "sam@x.com" })).length).toBe(2);
  });
  it("puts the brands of the linked orders on the ticket", async () => {
    const r = await ingestMessage(db, SHOP, mail({ bodyText: "about UD3304 please" }));
    expect(db.supportTicket.rows.find((t) => t.id === r.ticketId).brands).toEqual(["Humz", "Urban Deco"]);
    expect((await listTickets(db, SHOP, p("tab=all&brand=Urban Deco"), null)).rows).toHaveLength(1);
    expect((await listTickets(db, SHOP, p("tab=all&brand=Nothing"), null)).rows).toHaveLength(0);
  });
});

describe("sorting and flags", () => {
  it("skips mail from a supplier, and puts mail that matches no topic in the review tab", async () => {
    expect(await ingestMessage(db, SHOP, mail({ from: "sales@humz.co.uk", threadKey: "s", externalId: "s" }))).toMatchObject({ skipped: "supplier_sender" });
    await ingestMessage(db, SHOP, mail({ threadKey: "r", externalId: "r", subject: "Hello", bodyText: "just wondering" }));
    await ingestMessage(db, SHOP, mail({ threadKey: "d", externalId: "d", subject: "Damaged table", bodyText: "arrived broken" }));
    const list = await listTickets(db, SHOP, p("tab=review"), null);
    expect(list.rows).toHaveLength(1);
    expect(list.rows[0].department).toBeNull();
    expect(list.counts.review).toBe(1);
    expect(db.supportTicket.rows.find((t) => t.threadKey === "d").department).toBe("Damages and service issues");
  });
  it("sorts into the new topics by words, whichever mailbox the mail came to", async () => {
    const dept = async (key, subject, body) => { await ingestMessage(db, SHOP, mail({ mailboxId: box("accounts@cfsonline.co.uk").id, threadKey: key, externalId: key, subject, bodyText: body })); return db.supportTicket.rows.find((t) => t.threadKey === key).department; };
    expect(await dept("a", "Invoice please", "need a vat invoice")).toBe("Accounts");
    expect(await dept("b", "Return", "I changed my mind and want to return it")).toBe("Returns");
    expect(await dept("c", "Trade account", "do you offer trade prices")).toBe("Trade");
  });
  it("flags tickets waiting over 24 hours for managers only, and counts them", async () => {
    const t = (await ingestMessage(db, SHOP, mail({ sentAt: "2026-12-10T09:00:00Z" }))).ticketId;
    expect((await listTickets(db, SHOP, p("tab=flagged"), null, { manager: false })).error).toBe("forbidden");
    const res = await listTickets(db, SHOP, p("tab=flagged"), null, { manager: true });
    expect(res.rows.map((r) => r.id)).toEqual([t]);
    expect(res.rows[0].overdue).toBe(true);
    expect(res.counts.flagged).toBe(1);
    expect((await listTickets(db, SHOP, p("tab=all"), null)).counts.flagged).toBe(0);
  });
});

describe("assigning and priority", () => {
  it("marks tickets auto-assigned, then manual after a hand change, and assigns several at once", async () => {
    const a = (await ingestMessage(db, SHOP, mail({ threadKey: "a", externalId: "a" }))).ticketId;
    const b = (await ingestMessage(db, SHOP, mail({ threadKey: "b", externalId: "b" }))).ticketId;
    expect(db.supportTicket.rows.map((t) => t.assignedBy)).toEqual(["auto", "auto"]);
    expect(await bulkAssign(db, SHOP, [a, b, a], "s2", { name: "Ann" })).toEqual({ ok: true, changed: 2 });
    expect(db.supportTicket.rows.map((t) => [t.ownerName, t.assignedBy])).toEqual([["Bob", "manual"], ["Bob", "manual"]]);
    expect(await bulkAssign(db, SHOP, [a], "nope", null)).toEqual({ ok: false, error: "no_staff" });
    expect(await bulkAssign(db, SHOP, [], "s1", null)).toEqual({ ok: false, error: "bad_request" });
    expect(await bulkAssign(db, SHOP, [a, b], "", { name: "Ann" })).toEqual({ ok: true, changed: 2 });
    expect(db.supportTicket.rows.map((t) => t.ownerId)).toEqual([null, null]);
  });
  it("changes the priority", async () => {
    const a = (await ingestMessage(db, SHOP, mail())).ticketId;
    expect(await changeTicket(db, SHOP, a, { action: "priority", priority: "high" }, { name: "Ann" })).toEqual({ ok: true });
    expect((await getTicket(db, SHOP, a)).ticket.priority).toBe("high");
    expect(await changeTicket(db, SHOP, a, { action: "priority", priority: "urgent" }, { name: "Ann" })).toEqual({ ok: false, error: "bad_request" });
  });
});

describe("the daily overdue email", () => {
  const config = { enabled: true, fromAddress: "support@cfsonline.co.uk" };
  it("lists each staff member with their overdue tickets and queues one email per admin address, once a day", async () => {
    await ingestMessage(db, SHOP, mail({ threadKey: "a", externalId: "a", subject: "Where is it", sentAt: "2026-12-10T09:00:00Z" }));
    const now = Date.parse("2026-12-12T09:00:00Z");
    const html = overdueDigestHtml(await overdueTickets(db, SHOP, now), now);
    expect(html).toMatch(/Ann|Bob/);
    expect(html).toContain("unanswered for more than 24 hours");
    expect(html).toContain("Where is it");
    const sent = [];
    const enqueue = async (_db, drafts) => { const dup = sent.some((d) => d.dedupeKey === drafts[0].dedupeKey); if (!dup) sent.push(...drafts); return { duplicate: dup }; };
    expect(await queueOverdueDigest(db, enqueue, { shop: SHOP, config, to: ["boss@x.com", "b2@x.com"], now })).toEqual({ ok: true, queued: 2, overdue: 1 });
    expect(await queueOverdueDigest(db, enqueue, { shop: SHOP, config, to: ["boss@x.com", "b2@x.com"], now })).toMatchObject({ queued: 0 });
    expect(sent).toHaveLength(2);
    expect(await queueOverdueDigest(db, enqueue, { shop: SHOP, config, to: [], now })).toEqual({ ok: false, code: "no_recipients" });
    expect(await queueOverdueDigest(db, enqueue, { shop: SHOP, config: { enabled: false }, to: ["a@b.co"], now })).toEqual({ ok: false, code: "email_off" });
  });
  it("says nothing is overdue when nothing is", async () => {
    expect(overdueDigestHtml([], Date.now())).toBeNull();
    expect(await queueOverdueDigest(db, async () => ({}), { shop: SHOP, config, to: ["a@b.co"] })).toEqual({ ok: true, queued: 0, overdue: 0 });
  });
});
