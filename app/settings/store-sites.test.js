import { describe, expect, it } from "vitest";
import { addSite, listSites, setDefaultSite } from "./store-setup.server.js";

const HUB = "hub.myshopify.com";
const UD = "ud.myshopify.com";
const makeDb = (sites = []) => {
  const stores = [{ shop: HUB, isHub: true, linked: true }, { shop: UD, isHub: false, linked: true }];
  const rows = sites.map((code) => ({ shop: HUB, code, name: `Name ${code}` }));
  return {
    rows,
    emailSite: {
      findMany: async ({ where }) => rows.filter((r) => r.shop === where.shop),
      create: async ({ data }) => { rows.push(data); },
    },
    store: {
      findFirst: async ({ where }) => stores.find((s) => Object.entries(where).every(([k, v]) => s[k] === v)) ?? null,
      upsert: async () => {},
    },
    order: { updateMany: async () => {} },
  };
};

describe("addSite", () => {
  it("adds a site with its email details made from the website, kept under the hub", async () => {
    const db = makeDb();
    expect(await addSite(db, UD, { code: "CFSNEW", name: "New Shop", domain: "https://www.NewShop.co.uk/" })).toEqual({ ok: true, code: "CFSNEW" });
    expect(db.rows[0]).toMatchObject({ shop: HUB, code: "CFSNEW", name: "New Shop", url: "https://www.newshop.co.uk/", serviceEmail: "customerservice@newshop.co.uk", deliveriesEmail: "deliveries@newshop.co.uk", accountsEmail: "accounts@newshop.co.uk", fromName: "Customer Service New Shop", deliveriesFromName: "Deliveries New Shop", phone: "", logoUrl: "" });
  });
  it("refuses a bad code, name or website, and a site that exists (any capitalisation, also the usual six)", async () => {
    const db = makeDb(["ABC"]);
    for (const bad of [{ code: "A", name: "N", domain: "x.co.uk" }, { code: "has space", name: "N", domain: "x.co.uk" }, { code: "OK1", name: "", domain: "x.co.uk" }, { code: "OK1", name: "N", domain: "not a site" }, { code: "abc", name: "N", domain: "x.co.uk" }, { code: "ud", name: "N", domain: "x.co.uk" }]) {
      expect((await addSite(db, UD, bad)).ok).toBe(false);
    }
    expect(db.rows).toHaveLength(1);
  });
});

describe("sites", () => {
  it("lists the usual six first, then added sites", async () => {
    expect((await listSites(makeDb(["ZED", "ABC"]), UD)).map((s) => s.code)).toEqual(["CFS", "TFS", "FURN", "UD", "MM", "eBay", "ABC", "ZED"]);
  });
  it("lets a store use an added site (any capitalisation) and refuses one that does not exist", async () => {
    const db = makeDb(["ABC"]);
    expect(await setDefaultSite(db, UD, "abc")).toEqual({ ok: true, site: "ABC" });
    expect(await setDefaultSite(db, UD, "ud")).toEqual({ ok: true, site: "UD" });
    const no = await setDefaultSite(db, UD, "NOPE");
    expect(no.ok).toBe(false);
    expect(no.message).toMatch(/Add a site/);
    expect(await setDefaultSite(db, UD, "")).toEqual({ ok: true, site: null });
  });
});
