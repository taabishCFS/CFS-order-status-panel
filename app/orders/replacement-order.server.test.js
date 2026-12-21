import { beforeEach, describe, expect, it } from "vitest";
import { fakeSupportDb } from "../support/fake-db.js";
import { mapOrder } from "./map-order.js";
import { chargeableFor, createReplacement, labelOf, replacementDraft, replacementName } from "./replacement-order.server.js";

const SHOP = "hub.myshopify.com";
const OID = "gid://shopify/Order/10";
const orders = [{ shop: SHOP, orderId: OID, name: "#1052", site: "CFS", email: "sam@x.com", tags: [], shippingAddress: JSON.stringify({ name: "Sam Lee", address1: "1 High St", city: "Leeds", zip: "LS1 1AA", countryCodeV2: "GB" }), billingAddress: null }];
const lines = [
  { shop: SHOP, orderId: OID, lineId: "L1", title: "Oval table", variantTitle: "White", sku: "T1", vendor: "Humz", quantity: 2, priceMinor: 12000, lineStatusId: 3, variantId: "gid://shopify/ProductVariant/1", productId: "gid://shopify/Product/1", properties: [] },
  { shop: SHOP, orderId: OID, lineId: "L2", title: "Chair", variantTitle: null, sku: "C1", vendor: "Urban Deco", quantity: 1, priceMinor: 5000, lineStatusId: 3, properties: [] },
  { shop: SHOP, orderId: OID, lineId: "L3", title: "Gone", variantTitle: null, sku: "G1", vendor: "Humz", quantity: 1, priceMinor: 100, lineStatusId: 7, properties: [] },
];
const actor = { id: "s1", name: "Ann", source: "staff-member" };
let db, calls, saved;
const gql = async (query, { variables }) => {
  calls.push({ query, variables });
  if (/ReplacementSource/.test(query)) return Response.json({ data: { order: { currencyCode: "GBP", email: "sam@x.com", phone: null, shippingAddress: { provinceCode: null }, billingAddress: null } } });
  return Response.json({ data: { orderCreate: { order: { id: "gid://shopify/Order/11", name: "#1053", lineItems: { nodes: [{ id: "gid://shopify/LineItem/91", sku: "T1", title: "Oval table", variant: null }] } }, userErrors: [] } } });
};
const deps = () => ({ load: async () => ({ state: { schemaVersion: 1, order: null, lines: {}, history: [] }, digest: null }), commit: async (id, cur, next) => { saved.push({ id, next }); return { ok: true }; }, sync: async () => {}, now: () => "2026-12-22T10:00:00Z", newId: (() => { let n = 0; return () => `e${++n}`; })() });
const input = (o = {}) => ({ lineIds: ["L1"], quantities: { L1: 1 }, reason: "Leg snapped", type: "free", reasonType: "damaged", damagedBy: "supplier", expectedDate: "2027-01-10", ...o });
const run = (o = {}, d = deps()) => createReplacement(db, { shop: SHOP, graphql: gql, orderId: OID, input: input(o), actor, deps: d });

beforeEach(() => {
  calls = []; saved = [];
  db = fakeSupportDb({ orders, lines });
  db.supportTicketOrder.rows.push({ shop: SHOP, ticketId: "T9", orderId: OID, orderShop: SHOP, orderName: "CFS1052", matchedBy: "email" });
});

describe("replacement orders", () => {
  it("names a replacement R + the original number, with -2 for a second one", () => {
    expect(labelOf("CFS", "#1052")).toBe("CFS1052");
    expect(replacementName("CFS1052", 0)).toBe("RCFS1052");
    expect(replacementName("CFS1052", 1)).toBe("RCFS1052-2");
  });
  it("the order mirror shows the replacement-name tag as the order's name", () => {
    const o = { id: OID, name: "#1053", createdAt: "2026-12-22T00:00:00Z", updatedAt: "2026-12-22T00:00:00Z", tags: ["replacement-name:RCFS1052", "site:CFS"], lineItems: { nodes: [] } };
    expect(mapOrder(SHOP, o).order.name).toBe("RCFS1052");
  });
  it("offers only replaceable items (not cancelled) and the number it will use", async () => {
    const d = await replacementDraft(db, SHOP, OID);
    expect(d.replacementName).toBe("RCFS1052");
    expect(d.lines.map((l) => l.lineId)).toEqual(["L1", "L2"]);
  });
  it("creates a zero-charge, tagged order, sets statuses, writes a Service Issue row and links the tickets", async () => {
    const res = await run({}, deps());
    expect(res).toMatchObject({ ok: true, orderId: "gid://shopify/Order/11", name: "RCFS1052", issues: 1, warnings: [] });
    const create = calls.find((c) => /ReplacementCreate/.test(c.query)).variables;
    expect(create.order.tags).toContain("replacement-name:RCFS1052");
    expect(create.order.tags).toContain("replacement-of:CFS1052");
    expect(create.order.lineItems[0]).toMatchObject({ quantity: 1, priceSet: { shopMoney: { amount: "0.00", currencyCode: "GBP" } } });
    expect(create.order.note).toContain("120.00");
    expect(create.options).toMatchObject({ sendReceipt: false, inventoryBehaviour: "BYPASS" });
    expect(saved.find((s) => s.id === "gid://shopify/Order/11").next.order.statusId).toBe(37);
    expect(saved.find((s) => s.id === OID).next.lines.L1.statusId).toBe(6);
    expect(db.serviceIssue.rows[0]).toMatchObject({ orderNo: "CFS1052", brand: "Humz", process: "Replacement", chargeable: "Non Chargeable", qty: 1, status: "Open", price: "120.00" });
    expect(db.supportTicketOrder.rows.find((r) => r.orderId === "gid://shopify/Order/11")).toMatchObject({ ticketId: "T9", orderName: "RCFS1052" });
  });
  it("customer damage is chargeable, and 'item missing in warehouse' has no damager", async () => {
    expect(chargeableFor("customer")).toBe("Chargeable");
    await run({ damagedBy: "customer" });
    expect(db.serviceIssue.rows[0].chargeable).toBe("Chargeable");
    await run({ reasonType: "item_missing_in_warehouse", damagedBy: "customer" });
    expect(db.serviceIssue.rows[1].chargeable).toBeUndefined();
  });
  it("refuses missing details, two brands, cancelled items and bad quantities, creating nothing", async () => {
    expect(await run({ reason: " " })).toEqual({ ok: false, error: "reason_needed" });
    expect(await run({ type: "" })).toEqual({ ok: false, error: "type_needed" });
    expect(await run({ expectedDate: "" })).toEqual({ ok: false, error: "expected_date_needed" });
    expect(await run({ lineIds: [] })).toEqual({ ok: false, error: "no_lines" });
    expect(await run({ lineIds: ["L1", "L2"] })).toEqual({ ok: false, error: "more_than_one_brand" });
    expect(await run({ lineIds: ["L3"] })).toEqual({ ok: false, error: "line_not_replaceable" });
    expect(await run({ quantities: { L1: 5 } })).toEqual({ ok: false, error: "bad_qty" });
    expect(calls.some((c) => /ReplacementCreate/.test(c.query))).toBe(false);
  });
  it("reports a Shopify refusal and keeps going with a warning when a later step fails", async () => {
    const bad = async (q, o) => (/ReplacementCreate/.test(q) ? Response.json({ data: { orderCreate: { order: null, userErrors: [{ message: "Nope" }] } } }) : gql(q, o));
    expect(await createReplacement(db, { shop: SHOP, graphql: bad, orderId: OID, input: input(), actor, deps: deps() })).toEqual({ ok: false, error: "shopify", message: "Nope" });
    const res = await run({}, { ...deps(), commit: async () => ({ ok: false, reason: "stale", message: "stale" }) });
    expect(res.ok).toBe(true);
    expect(res.warnings).toHaveLength(2);
  });
});
