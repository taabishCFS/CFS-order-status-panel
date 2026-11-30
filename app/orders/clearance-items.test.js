import { describe, expect, it } from "vitest";
import { STORE, clearanceCsv, listClearance, parseClearanceParams } from "./clearance-items.server.js";

const O = (n) => `gid://shopify/Order/${n}`;

function fakeDb(orders, lines) {
  const lineOk = (l, where) => where.AND.every((c) => {
    if (c.shop) return true;
    if (c.title) return l.title.toLowerCase().includes(c.title.contains);
    if (c.OR) return l.lineStatusId === null || !c.OR[1].lineStatusId.notIn.includes(l.lineStatusId);
    if (c.lineStatusId !== undefined) return l.lineStatusId === c.lineStatusId;
    if (c.vendor) return (l.vendor ?? "").toLowerCase() === c.vendor.equals.toLowerCase();
    return true;
  });
  return {
    orderLine: {
      findMany: async ({ where, distinct }) => {
        if (distinct) return [...new Set(lines.filter((l) => l.title.toLowerCase().includes("clearance") && l.vendor).map((l) => l.vendor))].map((vendor) => ({ vendor }));
        return lines.filter((l) => lineOk(l, where));
      },
    },
    order: { findMany: async ({ where }) => orders.filter((o) => where.orderId.in.includes(o.orderId)) },
  };
}

const orders = [
  { orderId: O(1), name: "#1001", createdAt: new Date("2026-11-01T10:00:00Z"), gateway: "shopify_payments", sourceName: "web" },
  { orderId: O(2), name: "#1002", createdAt: new Date("2026-11-10T10:00:00Z"), gateway: "PayByCardStore", sourceName: "web" },
  { orderId: O(3), name: "#1003", createdAt: new Date("2026-11-20T10:00:00Z"), gateway: "manual", sourceName: "web" },
];
const line = (id, orderId, title, vendor, statusId, extra = {}) => ({ lineId: id, orderId, title, sku: `SKU${id}`, vendor, variantId: `gid://shopify/ProductVariant/${id}`, variantTitle: null, quantity: 1, priceMinor: 10000, discountMinor: 0, lineStatusId: statusId, expectedDate: null, ...extra });
const lines = [
  line("A", O(1), "Clearance Sofa", "Acme", 4),
  line("B", O(1), "Normal Bed", "Acme", 4),
  line("C", O(2), "CLEARANCE Table", "Birch", 3),
  line("D", O(3), "Clearance Lamp", "Acme", 6),
  line("E", O(3), "Clearance Chair", "Birch", null, { quantity: 2, discountMinor: 500 }),
];

describe("Clearance Ordered Items", () => {
  it("reads the filters", () => {
    expect(parseClearanceParams(new URLSearchParams(""))).toEqual({ brand: "", status: "", q: "", page: 1, all: false });
    expect(parseClearanceParams(new URLSearchParams("status=6&q=%231003"))).toMatchObject({ status: 6, q: "1003" });
    expect(parseClearanceParams(new URLSearchParams("status=all")).status).toBe("all");
    expect(parseClearanceParams(new URLSearchParams("status=999")).status).toBe("");
  });

  it("lists open clearance items, newest order first", async () => {
    const r = await listClearance(fakeDb(orders, lines), "s", parseClearanceParams(new URLSearchParams("")));
    expect(r.rows.map((x) => x.lineId)).toEqual(["E", "C", "A"]);
    expect(r.rows[1]).toMatchObject({ store: true, brand: "Birch", orderName: "#1002" });
    expect(r.brands).toEqual(["Acme", "Birch"]);
  });

  it("filters by status, brand, store orders and order number", async () => {
    const db = fakeDb(orders, lines);
    const ids = async (qs) => (await listClearance(db, "s", parseClearanceParams(new URLSearchParams(qs)))).rows.map((x) => x.lineId);
    expect(await ids("status=6")).toEqual(["D"]);
    expect(await ids("status=all")).toEqual(["D", "E", "C", "A"]);
    expect(await ids("brand=acme")).toEqual(["A"]);
    expect(await ids(`brand=${STORE}`)).toEqual(["C"]);
    expect(await ids("q=1001")).toEqual(["A"]);
  });

  it("exports with Shopify's cost and range, or blanks when Shopify cannot be read", async () => {
    const graphql = async () => ({ json: async () => ({ data: { nodes: [{ id: "gid://shopify/ProductVariant/E", inventoryItem: { unitCost: { amount: "40.00" } }, product: { collections: { nodes: [{ title: "Chairs" }] } } }] } }) });
    const out = await clearanceCsv(fakeDb(orders, lines), graphql, "s", parseClearanceParams(new URLSearchParams("q=1003")));
    const [head, row] = out.csv.replace("﻿", "").split("\r\n");
    expect(head).toBe("Order Date,Order Number,Brand Name,Range Name,Product Name,Options,Product Code,Exp. Delivery,Sale Price,Qty,Total Price,Cost Price,Total Cost,Order Status");
    expect(row).toBe("20/11/2026,#1003,Birch,Chairs,Clearance Chair,,SKUE,,100.00,2,195.00,40.00,80.00,");
    const broken = await clearanceCsv(fakeDb(orders, lines), async () => { throw new Error("down"); }, "s", parseClearanceParams(new URLSearchParams("")));
    expect(broken).toMatchObject({ count: 3, costLookup: "unavailable" });
  });
});
