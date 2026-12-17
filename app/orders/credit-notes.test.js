import { describe, expect, it } from "vitest";
import { changeCredit, creditsCsv, listCredits, parseCreditParams, readCreditChange } from "./credit-notes.server.js";
import { upsertOrder } from "./mirror.server.js";
import { readStatusState } from "./status-state.js";

const O = (n) => `gid://shopify/Order/${n}`;
const NO_COSTS = async () => ({ json: async () => ({ data: { nodes: [] } }) });
const STAFF = { id: "1", name: "Ali", source: "verified" };

function fakeDb(notes, lines) {
  return {
    creditNote: {
      findMany: async ({ where }) => notes.filter((n) => (where.amountMinor ? n.amountMinor > 0 : true) && (!where.lineId || where.lineId.in.includes(n.lineId)))
        .sort((a, b) => b.createdAt - a.createdAt),
      findFirst: async ({ where }) => notes.find((n) => n.id === where.id) ?? null,
      update: async ({ where, data }) => Object.assign(notes.find((n) => n.id === where.id), data),
      updateMany: async ({ where, data }) => {
        const hit = notes.filter((n) => where.id.in.includes(n.id) && n.received === where.received);
        hit.forEach((n) => Object.assign(n, data));
        return { count: hit.length };
      },
      create: async ({ data }) => notes.push({ id: notes.length + 1, received: false, used: false, ...data }),
    },
    orderLine: { findMany: async ({ where }) => lines.filter((l) => where.lineId.in.includes(l.lineId)) },
  };
}

const note = (id, lineId, amountMinor, extra = {}) => ({ id, shop: "s", orderId: O(id), lineId, orderName: `#10${id}`, amountMinor, stampAt: null, received: false, receivedBy: null, used: false, usedBy: null, updatedByName: "Sam", createdAt: new Date(2026, 10, id), ...extra });
const line = (lineId, vendor, statusId, extra = {}) => ({ lineId, title: `Item ${lineId}`, sku: `SKU${lineId}`, vendor, variantId: `v${lineId}`, variantTitle: null, quantity: 1, lineStatusId: statusId, ...extra });

describe("Credit Note", () => {
  it("keeps the credit note amount typed with Awaiting Credit Note", () => {
    const r = readStatusState(JSON.stringify({ lines: { L: { statusId: 21, at: "2026-11-20T10:00:00Z", extras: { creditNoteAmount: "125.50" } }, M: { statusId: 22, extras: { creditNoteAmount: "9.00" } } } }));
    expect(r.lines.L.creditNoteAmount).toBe("125.50");
    expect(r.lines.M.creditNoteAmount).toBe(null);
  });

  it("makes a record when an order is saved with an amount, and takes a new amount only from a new Awaiting Credit Note", async () => {
    const notes = [];
    const tx = { ...fakeDb(notes, []), order: { findUnique: async () => null, upsert: async () => {} }, store: { findUnique: async () => null }, orderLine: { deleteMany: async () => {}, createMany: async () => {} } };
    const db = { $transaction: async (fn) => fn(tx) };
    const m = { currency: "GBP", minor: 0 };
    const order = { shop: "s", orderId: O(1), name: "#1001", shopifyUpdatedAt: new Date(), total: m, subtotal: m, discount: m, shipping: m, outstanding: m, refunded: m };
    const l = { shop: "s", orderId: O(1), lineId: "L", price: { currency: "GBP", minor: 100 }, discount: { minor: 0 }, creditNoteAmount: "125.50", statusAt: "2026-11-20T10:00:00Z", statusBy: "Sam" };
    await upsertOrder(db, { order, lines: [l] });
    expect(notes).toMatchObject([{ lineId: "L", amountMinor: 12550, orderName: "#1001", updatedByName: "Sam" }]);
    notes[0].amountMinor = 10000; // changed on the page
    await upsertOrder(db, { order, lines: [l] });
    expect(notes[0].amountMinor).toBe(10000);
    await upsertOrder(db, { order, lines: [{ ...l, creditNoteAmount: "80.00", statusAt: "2026-11-25T10:00:00Z" }] });
    expect(notes[0].amountMinor).toBe(8000);
    expect(notes).toHaveLength(1);
  });

  it("lists credit notes with filters, counts and the pending total", async () => {
    const notes = [note(1, "A", 5000), note(2, "B", 3000, { received: true }), note(3, "C", 2000, { used: true }), note(4, "D", 1000), note(5, "E", 0), note(6, "F", 700), note(7, "G", 400)];
    const lines = [line("A", "Acme", 21), line("B", "Acme", 21), line("C", "Birch", 21), line("D", "Birch", 22), line("E", "Acme", 21), line("F", "Acme", 9)];
    const r = await listCredits(fakeDb(notes, lines), NO_COSTS, "s", parseCreditParams(new URLSearchParams("")));
    expect(r.rows.map((x) => x.lineId ?? x.orderName)).toEqual(["#107", "#104", "#103", "#102", "#101"]);
    expect(r.rows[0]).toMatchObject({ removed: true, product: null });
    expect(r.rows[1].received).toBe(true); // already at Credit Note Received
    expect(r.pendingMinor).toBe(5000 + 400);
    expect(r.brands).toEqual([{ brand: "Acme", count: 2 }, { brand: "Birch", count: 2 }]);
    const acme = await listCredits(fakeDb(notes, lines), NO_COSTS, "s", parseCreditParams(new URLSearchParams("brand=acme")));
    expect(acme.rows.map((x) => x.orderName)).toEqual(["#102", "#101"]);
    expect(acme.statuses).toEqual([{ statusId: 21, label: "Awaiting Credit Note", count: 2 }]);
    const byCode = await listCredits(fakeDb(notes, lines), NO_COSTS, "s", parseCreditParams(new URLSearchParams("q=skuc")));
    expect(byCode.rows.map((x) => x.orderName)).toEqual(["#103"]);
  });

  it("checks and applies changes", async () => {
    expect(readCreditChange({ id: 1, amount: "12.5" })).toEqual({ value: { kind: "amount", id: 1, amountMinor: 1250 } });
    expect(readCreditChange({ id: 1, amount: "abc" })).toEqual({ error: "bad_amount" });
    expect(readCreditChange({ received: [] })).toEqual({ error: "nothing_selected" });
    expect(readCreditChange({ used: 2, value: "yes" })).toEqual({ error: "bad_request" });
    const notes = [note(1, "A", 5000), note(2, "B", 3000, { received: true })];
    const db = fakeDb(notes, []);
    expect(await changeCredit(db, "s", { kind: "received", ids: [1, 2] }, STAFF)).toEqual({ ok: true, count: 1 });
    expect(notes[0]).toMatchObject({ received: true, receivedBy: "Ali" });
    await changeCredit(db, "s", { kind: "used", id: 1, used: true }, STAFF);
    expect(notes[0]).toMatchObject({ used: true, usedBy: "Ali", updatedByName: "Ali" });
    await changeCredit(db, "s", { kind: "amount", id: 2, amountMinor: 999 }, STAFF);
    expect(notes[1].amountMinor).toBe(999);
    expect(await changeCredit(db, "s", { kind: "used", id: 99, used: true }, STAFF)).toEqual({ ok: false, error: "not_found" });
  });

  it("downloads the filtered list with Shopify's unit cost", async () => {
    const graphql = async () => ({ json: async () => ({ data: { nodes: [{ id: "vA", inventoryItem: { unitCost: { amount: "45.00" } }, product: { collections: { nodes: [] } } }] } }) });
    const out = await creditsCsv(fakeDb([note(1, "A", 5000)], [line("A", "Acme", 21)]), graphql, "s", parseCreditParams(new URLSearchParams("")));
    const [head, row] = out.csv.replace("﻿", "").split("\r\n");
    expect(head).toBe("Order No.,Item,Options,Code,Brand,Qty,Unit Cost,Credit Amount,Order Status,Credit Received?,Received By,Used?,Last Updated By");
    expect(row).toBe("#101,Item A,,SKUA,Acme,1,45.00,50.00,Awaiting Credit Note,No,,No,Sam");
  });
});
