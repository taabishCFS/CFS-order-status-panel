import { describe, expect, it } from "vitest";
import { addDamage, listDamage, orderDamage, parseDamageParams, readDamageAdd, readDamageRemove, readDamageStage, removeDamage } from "./damage-items.server.js";

const ORDER = "gid://shopify/Order/1";
const STAFF = { id: "1", name: "Ali", source: "verified" };
const UPLOADED = "https://shopify-staged-uploads.storage.googleapis.com/tmp/x.jpg";

function fakeDb(items = []) {
  const textHit = (d, where) => where.AND.every((c) => {
    if (c.shop) return true;
    if (c.vendor) return (d.vendor ?? "").toLowerCase() === c.vendor.equals.toLowerCase();
    if (c.OR) return c.OR.some((o) => { const [k, v] = Object.entries(o)[0]; return (d[k] ?? "").toLowerCase().includes(v.contains.toLowerCase()); });
    return true;
  });
  return {
    items,
    damageItem: {
      findMany: async ({ where, distinct, skip = 0, take }) => {
        if (distinct) return [...new Set(items.map((d) => d.vendor).filter(Boolean))].map((vendor) => ({ vendor }));
        let out = items.filter((d) => (where.orderId ? d.orderId === where.orderId : true) && (where.id ? where.id.in.includes(d.id) : true) && (where.AND ? textHit(d, where) : true));
        if (where.orderId) out.sort((a, b) => a.id - b.id); else out.sort((a, b) => b.createdAt - a.createdAt);
        return take ? out.slice(skip, skip + take) : out;
      },
      count: async ({ where }) => items.filter((d) => textHit(d, where)).length,
      update: async ({ where, data }) => Object.assign(items.find((d) => d.id === where.id), data),
      create: async ({ data }) => { const d = { id: items.length + 1, createdAt: new Date(), ...data }; items.push(d); return d; },
      deleteMany: async ({ where }) => { const before = items.length; for (const id of where.id.in) items.splice(items.findIndex((d) => d.id === id), 1); return { count: before - items.length }; },
    },
    orderLine: { findFirst: async ({ where }) => (where.lineId === "L1" ? { title: "Sofa", sku: "S1", vendor: "Acme", quantity: 2 } : null) },
    order: { findFirst: async () => ({ name: "#1038" }) },
  };
}
const shopify = (data) => {
  const calls = [];
  const graphql = async (query, { variables }) => { calls.push({ query, variables }); return { json: async () => ({ data: typeof data === "function" ? data(query) : data }) }; };
  return { graphql, calls };
};
const item = (id, extra = {}) => ({ id, shop: "s", orderId: ORDER, orderName: "#1038", lineId: "L1", title: "Sofa", sku: "S1", vendor: "Acme", qty: 1, reason: "Torn", fileId: `gid://shopify/MediaImage/${id}`, fileUrl: `https://cdn/x${id}.jpg`, addedBy: "Sam", createdAt: new Date(2026, 10, id), ...extra });

describe("Damage Item(s)", () => {
  it("checks the photo and the Add", () => {
    expect(readDamageStage({ filename: "a.pdf", mimeType: "application/pdf", size: 10 })).toEqual({ error: "not_image" });
    expect(readDamageStage({ filename: "a.jpg", mimeType: "image/jpeg", size: 30 * 1024 * 1024 })).toEqual({ error: "too_big" });
    expect(readDamageAdd({ lineId: "", qty: 1, resourceUrl: UPLOADED })).toEqual({ error: "no_item" });
    expect(readDamageAdd({ lineId: "L1", qty: 0, resourceUrl: UPLOADED })).toEqual({ error: "bad_qty" });
    expect(readDamageAdd({ lineId: "L1", qty: 1, resourceUrl: "https://evil.example/x.jpg" })).toEqual({ error: "no_photo" });
    expect(readDamageAdd({ lineId: "L1", qty: 1, reason: " Torn ", resourceUrl: UPLOADED, filename: "x.jpg" }).value).toMatchObject({ reason: "Torn" });
  });

  it("records the damage with a Shopify file, never more than the order has", async () => {
    const db = fakeDb();
    const { graphql } = shopify({ fileCreate: { files: [{ id: "gid://shopify/MediaImage/9", image: null }], userErrors: [] } });
    const v = readDamageAdd({ lineId: "L1", qty: 2, reason: "Torn", resourceUrl: UPLOADED, filename: "x.jpg" }).value;
    expect(await addDamage(db, graphql, "s", ORDER, { ...v, qty: 3 }, STAFF)).toEqual({ ok: false, error: "too_many" });
    expect(await addDamage(db, graphql, "s", ORDER, { ...v, lineId: "L9" }, STAFF)).toEqual({ ok: false, error: "no_item" });
    const r = await addDamage(db, graphql, "s", ORDER, v, STAFF);
    expect(r.item).toMatchObject({ orderName: "#1038", title: "Sofa", brand: "Acme", qty: 2, reason: "Torn", fileId: "gid://shopify/MediaImage/9", url: null, addedBy: "Ali" });
  });

  it("fills in photo links once Shopify has processed them", async () => {
    const db = fakeDb([item(1, { fileUrl: null })]);
    const { graphql } = shopify({ nodes: [{ id: "gid://shopify/MediaImage/1", image: { url: "https://cdn/ready.jpg" } }] });
    const r = await orderDamage(db, graphql, "s", ORDER);
    expect(r.items[0].url).toBe("https://cdn/ready.jpg");
    expect(db.items[0].fileUrl).toBe("https://cdn/ready.jpg");
  });

  it("lists newest first with brand filter and search", async () => {
    const db = fakeDb([item(1), item(2, { vendor: "Birch", orderName: "#1040" }), item(3)]);
    const { graphql } = shopify({});
    const all = await listDamage(db, graphql, "s", parseDamageParams(new URLSearchParams("")));
    expect(all.rows.map((r) => r.id)).toEqual([3, 2, 1]);
    expect(all.brands).toEqual(["Acme", "Birch"]);
    expect((await listDamage(db, graphql, "s", parseDamageParams(new URLSearchParams("brand=birch")))).rows.map((r) => r.id)).toEqual([2]);
    expect((await listDamage(db, graphql, "s", parseDamageParams(new URLSearchParams("q=%231040")))).rows.map((r) => r.id)).toEqual([2]);
  });

  it("deletes records and their Shopify files, even ones already gone from Shopify", async () => {
    expect(readDamageRemove({ remove: [] })).toEqual({ error: "nothing_selected" });
    const db = fakeDb([item(1), item(2)]);
    const { graphql, calls } = shopify({ fileDelete: { deletedFileIds: [], userErrors: [{ message: "File does not exist" }] } });
    expect(await removeDamage(db, graphql, "s", [1])).toEqual({ ok: true, count: 1 });
    expect(calls[0].variables.ids).toEqual(["gid://shopify/MediaImage/1"]);
    expect(db.items.map((d) => d.id)).toEqual([2]);
    const refused = shopify({ fileDelete: { deletedFileIds: [], userErrors: [{ message: "Access denied" }] } });
    expect(await removeDamage(db, refused.graphql, "s", [2])).toMatchObject({ ok: false, error: "shopify" });
    expect(db.items).toHaveLength(1);
  });
});
