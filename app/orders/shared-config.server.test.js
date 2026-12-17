import { describe, expect, it } from "vitest";
import { hubOf, sharedConfig, toHub } from "./shared-config.server.js";

const HUB = "hub.myshopify.com";
const UD = "ud.myshopify.com";
const fakeBase = (rows) => ({ store: { findFirst: async ({ where }) => rows.find((r) => Object.entries(where).every(([k, v]) => r[k] === v)) ?? null } });
const rows = [{ shop: HUB, isHub: true, linked: true }, { shop: UD, isHub: false, linked: true }, { shop: "off.myshopify.com", isHub: false, linked: false }];
const fresh = () => ({ map: new Map(), at: Date.now() });

describe("hubOf", () => {
  it("is the hub for a linked store that is not the hub, and null for the hub, an unlinked store or when no hub is set", async () => {
    expect(await hubOf(fakeBase(rows), UD, fresh())).toBe(HUB);
    expect(await hubOf(fakeBase(rows), HUB, fresh())).toBeNull();
    expect(await hubOf(fakeBase(rows), "off.myshopify.com", fresh())).toBeNull();
    expect(await hubOf(fakeBase(rows.slice(1)), UD, fresh())).toBeNull();
  });
});

describe("toHub", () => {
  it("turns the sister store's shop into the hub's at any depth, in filters, data and compound keys", async () => {
    const args = { where: { shop: UD, brand: "Birlea", shop_brand: { shop: UD, brand: "Birlea" } }, create: { shop: UD, email: "a@x.com" }, data: [{ shop: UD }, { shop: HUB }] };
    expect(await toHub(fakeBase(rows), args, fresh())).toEqual({ where: { shop: HUB, brand: "Birlea", shop_brand: { shop: HUB, brand: "Birlea" } }, create: { shop: HUB, email: "a@x.com" }, data: [{ shop: HUB }, { shop: HUB }] });
  });
  it("leaves args alone for the hub, and filters that are not a plain shop", async () => {
    const args = { where: { shop: HUB } };
    expect(await toHub(fakeBase(rows), args, fresh())).toBe(args);
    const list = { where: { shop: { in: [UD, HUB] } } };
    expect(await toHub(fakeBase(rows), list, fresh())).toBe(list);
  });
});

describe("sharedConfig", () => {
  it("hooks every operation of the shared tables, and no other", async () => {
    let config;
    const prisma = { ...fakeBase(rows), $extends: (c) => { config = c; return "extended"; } };
    expect(sharedConfig(prisma)).toBe("extended");
    expect(Object.keys(config.query).sort()).toEqual(expect.arrayContaining(["brandDiscount", "brandTerms", "supplierContact", "freeStock", "staffMember"]));
    expect(Object.keys(config.query)).not.toContain("order");
    expect(Object.keys(config.query).sort()).toContain("emailSite");
    let seen;
    await config.query.supplierContact.$allOperations({ args: { where: { shop: UD } }, query: async (a) => { seen = a; } });
    expect(seen).toEqual({ where: { shop: HUB } });
  });
});
