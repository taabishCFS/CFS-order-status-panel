import { describe, expect, it } from "vitest";
import { digestOf, stateInDb, withOrderState } from "./order-state.server.js";

const SHOP = "ud.myshopify.com";
const ORDER = "gid://shopify/Order/1";
const makeDb = () => {
  const rows = new Map();
  const key = (w) => `${w.shop}|${w.orderId}`;
  return {
    rows,
    orderState: {
      findUnique: async ({ where }) => rows.get(key(where.shop_orderId)) ?? null,
      findMany: async ({ where }) => [...rows.values()].filter((r) => r.shop === where.shop && where.orderId.in.includes(r.orderId)),
      upsert: async ({ where, create, update }) => { const k = key(where.shop_orderId); rows.set(k, rows.has(k) ? { ...rows.get(k), ...update } : create); },
    },
  };
};
const real = (data) => async () => new Response(JSON.stringify({ data }));
const LOAD = "query CfsStatus($id: ID!) { order(id: $id) { metafield { value } } }";
const SAVE = "mutation CfsStatusSave($metafields: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $metafields) { userErrors { code } } }";
const save = (g, value, compareDigest) => g(SAVE, { variables: { metafields: [{ ownerId: ORDER, value, compareDigest }] } }).then((r) => r.json());

describe("withOrderState", () => {
  it("loads from the real store when nothing is saved, saves to our table and loads that next", async () => {
    const db = makeDb();
    const g = withOrderState(db, SHOP, real({ order: { metafield: { value: "OLD", compareDigest: "d0" } } }));
    expect((await (await g(LOAD, { variables: { id: ORDER } })).json()).data.order.metafield.value).toBe("OLD");
    const first = await save(g, "V1", "d0");
    expect(first.data.metafieldsSet.userErrors).toEqual([]);
    const digest = first.data.metafieldsSet.metafields[0].compareDigest;
    expect(digest).toBe(digestOf("V1"));
    expect((await (await g(LOAD, { variables: { id: ORDER } })).json()).data.order.metafield).toEqual({ value: "V1", compareDigest: digest });
  });
  it("refuses a save made from an out-of-date copy as stale", async () => {
    const db = makeDb();
    const g = withOrderState(db, SHOP, real({}));
    await save(g, "V1", null);
    const stale = await save(g, "V2", "something-else");
    expect(stale.data.metafieldsSet.userErrors[0].code).toBe("STALE_OBJECT");
    expect(db.rows.get(`${SHOP}|${ORDER}`).value).toBe("V1");
  });
  it("keeps records per store", async () => {
    const db = makeDb();
    await save(withOrderState(db, SHOP, real({})), "V1", null);
    const other = withOrderState(db, "tfs.myshopify.com", real({ order: { metafield: null } }));
    expect((await (await other(LOAD, { variables: { id: ORDER } })).json()).data.order.metafield).toBeNull();
  });
  it("puts the saved record into an order read that selects it, single order or list", async () => {
    const db = makeDb();
    await save(withOrderState(db, SHOP, real({})), "SAVED", null);
    const q = 'query { orders { nodes { id metafield(namespace: "$app", key: "cfs_status") { value } } } order(id: "x") { id metafield(namespace: "$app", key: "cfs_status") { value } } }';
    const g = withOrderState(db, SHOP, real({
      orders: { nodes: [{ id: ORDER, metafield: null }, { id: "gid://shopify/Order/2", metafield: { value: "KEEP" } }] },
      order: { id: ORDER, metafield: { value: "STALE" } },
    }));
    const body = await (await g(q)).json();
    expect(body.data.orders.nodes[0].metafield.value).toBe("SAVED");
    expect(body.data.orders.nodes[1].metafield.value).toBe("KEEP");
    expect(body.data.order.metafield.value).toBe("SAVED");
  });
});

describe("stateInDb", () => {
  const rows = [{ shop: "hub.myshopify.com", isHub: true, linked: true }, { shop: SHOP, isHub: false, linked: true }, { shop: "off.myshopify.com", isHub: false, linked: false }];
  const db = (list) => ({ store: { findFirst: async ({ where }) => list.find((r) => Object.entries(where).every(([k, v]) => r[k] === v)) ?? null } });
  it("is true only for a linked store that is not the hub, and only when a hub is set", async () => {
    expect(await stateInDb(db(rows), SHOP)).toBe(true);
    expect(await stateInDb(db(rows), "hub.myshopify.com")).toBe(false);
    expect(await stateInDb(db(rows), "off.myshopify.com")).toBe(false);
    expect(await stateInDb(db(rows.slice(1)), SHOP)).toBe(false);
  });
});
