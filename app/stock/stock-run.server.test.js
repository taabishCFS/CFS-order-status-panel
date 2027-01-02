import { describe, expect, it } from "vitest";
import { listRuns, loadStockSettings, pickTargets, previewStock, saveStockSettings, startStockRun } from "./stock-run.server.js";
import { applyPlan, call, readItems, readTypes } from "./stock-shopify.server.js";
import { planStock } from "./stock-rules.js";

const TODAY = new Date("2027-01-10T09:00:00Z");
const HUB = "hub.myshopify.com";
const OTHER = "ud.myshopify.com";

const productNode = {
  id: "gid://shopify/Product/1", title: "Saint Wooden Bed", vendor: "Limelight",
  code: { value: "S01" }, inout: { value: "OUT OF STOCK" }, due: { value: "NA" }, lead: null,
  variants: { nodes: [
    { id: "gid://shopify/ProductVariant/11", sku: "UD-1", title: "Brown / 3ft", inventoryQuantity: 0, selectedOptions: [{ name: "Size", value: "3ft" }], vcode: { value: "S01" }, inout: { value: "OUT OF STOCK" }, due: { value: "NA" }, lead: null, ovr: null, cut: null, inventoryItem: { id: "gid://shopify/InventoryItem/111", tracked: true, inventoryLevels: { nodes: [{ location: { id: "gid://shopify/Location/9" } }] } } },
    { id: "gid://shopify/ProductVariant/12", sku: "UD-2", title: "Brown / 4ft", inventoryQuantity: 5, selectedOptions: [{ name: "Size", value: "4ft" }], vcode: { value: "S05" }, inout: { value: "IN STOCK" }, due: { value: "NA" }, lead: { value: "7-14 Days" }, ovr: null, cut: null, inventoryItem: { id: "gid://shopify/InventoryItem/112", tracked: true, inventoryLevels: { nodes: [{ location: { id: "gid://shopify/Location/9" } }] } } },
  ] },
};

function fakeStore({ failQty = false } = {}) {
  const log = { queries: [], qty: [], meta: [] };
  const graphql = async (query, { variables } = {}) => {
    const q = String(query);
    log.queries.push(q.match(/(query|mutation)\s+(\w+)/)?.[2]);
    let data;
    if (q.includes("StockRead")) data = { products: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [productNode] } };
    else if (q.includes("StockDefs")) data = { metafieldDefinitions: { nodes: [{ key: "inoutstock", type: { name: "single_line_text_field" } }] } };
    else if (q.includes("StockQty")) { log.qty.push({ key: /@idempotent\(key: "([^"]+)"/.exec(q)?.[1], input: variables.input }); data = { inventorySetQuantities: { userErrors: failQty ? [{ message: "nope" }] : [] } }; }
    else if (q.includes("StockMeta")) { log.meta.push(...variables.metafields); data = { metafieldsSet: { userErrors: [] } }; }
    return { json: async () => ({ data }) };
  };
  return { graphql, log };
}

function fakeDb({ on = true, targets = [HUB], readOnlyTarget } = {}) {
  void readOnlyTarget;
  let n = 0;
  const runs = [];
  const settings = { stockUpdatesOn: on, stockTargetShops: targets };
  return {
    runs,
    shopSetting: { findFirst: async () => settings, upsert: async ({ update }) => Object.assign(settings, update) },
    store: { findMany: async () => [{ shop: HUB, name: "CFS", isHub: true }, { shop: OTHER, name: "Urban Deco", isHub: false }] },
    supplierMaster: { findFirst: async ({ where }) => (where.id === "s1" ? { id: "s1", name: "Limelight", vendor: "Limelight", deliveryTime: "7-14 Days" } : where.id === "s2" ? { id: "s2", name: "Unlinked", vendor: null } : null) },
    stockRun: {
      create: async ({ data }) => { const r = { id: `r${++n}`, startedAt: new Date(), finishedAt: null, counts: null, result: null, error: null, status: "running", ...data }; runs.push(r); return r; },
      update: async ({ where, data }) => Object.assign(runs.find((r) => r.id === where.id), data),
      findMany: async () => [...runs].reverse(),
    },
  };
}

describe("Shopify layer", () => {
  it("reads a brand's variants into the items the rules expect", async () => {
    const { graphql } = fakeStore();
    const items = await readItems(graphql, ["Limelight"]);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ sku: "UD-1", option: "3ft", codes: { variantCode: "S01", productCode: "S01" }, current: { qty: 0, status: "OUT OF STOCK" }, locationId: "gid://shopify/Location/9", tracked: true });
    expect(await readItems(graphql, [])).toEqual([]);
  });
  it("writes quantities with an idempotency key, then the status fields, and reports what was saved", async () => {
    const store = fakeStore();
    const items = await readItems(store.graphql, ["Limelight"]);
    const plan = planStock(items, [{ code: "S01", onHand: "4" }, { code: "S05", onHand: "0", nextDate: "01/03/2027" }], { leadTime: "7-14 Days", today: TODAY });
    const out = await applyPlan(store.graphql, plan, { types: await readTypes(store.graphql) });
    expect(out).toMatchObject({ quantities: 2, failed: [] });
    expect(store.log.qty[0].key).toMatch(/^[0-9a-f-]{36}$/);
    expect(store.log.qty[0].input.quantities).toEqual([
      { inventoryItemId: "gid://shopify/InventoryItem/111", locationId: "gid://shopify/Location/9", quantity: 4, changeFromQuantity: null },
      { inventoryItemId: "gid://shopify/InventoryItem/112", locationId: "gid://shopify/Location/9", quantity: 0, changeFromQuantity: null },
    ]);
    const keys = store.log.meta.map((m) => `${m.ownerId.split("/").pop()}:${m.key}=${m.value}`);
    expect(keys).toContain("11:inoutstock=IN STOCK");
    expect(keys).toContain("11:vnotificationtitle=7-14 Days");
    expect(keys).toContain("12:inoutstock=OUT OF STOCK");
    expect(keys).toContain("12:duedate=2027-03-01");
    expect(store.log.meta.find((m) => m.key === "inoutstock").type).toBe("single_line_text_field");
  });
  it("clears an order-ahead override that no longer applies", async () => {
    const store = fakeStore();
    const items = await readItems(store.graphql, ["Limelight"]);
    items[0].override = "IN STOCK"; items[0].overrideCutoff = "2027-03-01"; items.forEach((i) => { i.productOverride = "IN STOCK"; });
    const plan = planStock(items, [{ code: "S01", onHand: "4" }], { today: TODAY });
    let deleted = [];
    const graphql = async (q, o) => (String(q).includes("StockClear") ? (deleted = o.variables.metafields, { json: async () => ({ data: { metafieldsDelete: { userErrors: [] } } }) }) : store.graphql(q, o));
    const out = await applyPlan(graphql, plan, { types: { variant: {}, product: {} } });
    expect(out.cleared).toBe(3);
    expect(deleted.map((d) => `${d.ownerId.split("/").pop()}:${d.key}`)).toEqual(["11:stock_status_override", "11:override_cutoff", "1:stock_status_override"]);
  });
  it("reports a refused batch and goes on", async () => {
    const store = fakeStore({ failQty: true });
    const items = await readItems(store.graphql, ["Limelight"]);
    const plan = planStock(items, [{ code: "S01", onHand: "4" }], { today: TODAY });
    const out = await applyPlan(store.graphql, plan, { types: { variant: {}, product: {} } });
    expect(out.quantities).toBe(0);
    expect(out.failed[0].message).toBe("nope");
    expect(out.metafields).toBeGreaterThan(0);
  });
  it("waits and tries again when throttled, and explains an access error", async () => {
    let n = 0;
    const graphql = async () => ({ json: async () => (++n === 1 ? { errors: [{ message: "Throttled", extensions: { code: "THROTTLED" } }] } : { data: { ok: 1 } }) });
    expect(await call(graphql, "query A { x }", {}, { sleep: async () => {} })).toEqual({ ok: 1 });
    const denied = async () => ({ json: async () => ({ errors: [{ message: "Access denied for inventorySetQuantities field. Required access: write_inventory" }] }) });
    await expect(call(denied, "mutation A { x }", {}, { sleep: async () => {} })).rejects.toThrow(/shopify app deploy/);
  });
});

describe("settings", () => {
  it("defaults to the hub, and keeps only known stores", async () => {
    expect(pickTargets(null, [{ shop: OTHER }, { shop: HUB, isHub: true }])).toEqual([HUB]);
    expect(pickTargets(["nope", OTHER], [{ shop: OTHER }, { shop: HUB, isHub: true }])).toEqual([OTHER]);
    const db = fakeDb({ on: false, targets: null });
    expect(await loadStockSettings(db, "s", { READ_ONLY_SHOPS: OTHER })).toMatchObject({ on: false, targets: [HUB], stores: [{ shop: HUB, readOnly: false }, { shop: OTHER, readOnly: true }] });
    expect((await saveStockSettings(db, "s", { on: true, targets: [OTHER, "junk"] }, { id: "1", name: "Sam" })).ok).toBe(true);
    expect(await loadStockSettings(db, "s", {})).toMatchObject({ on: true, targets: [OTHER] });
    expect((await saveStockSettings(db, "s", { on: true, targets: ["junk"] }, null)).ok).toBe(false);
  });
});

describe("preview and run", () => {
  const rows = [{ code: "S01", onHand: "4" }, { code: "NEW", onHand: "2" }];
  it("previews every target store and writes nothing", async () => {
    const store = fakeStore();
    const out = await previewStock(fakeDb(), "s", { supplierId: "s1", rows, getAdmin: async () => ({ graphql: store.graphql }), today: TODAY, env: {} });
    expect(out.ok).toBe(true);
    expect(out.stores[0].counts).toMatchObject({ variants: 2, matched: 1, changed: 1, notInList: 1, notInShopify: 1 });
    expect(out.stores[0].notInShopify[0].code).toBe("NEW");
    expect(store.log.qty).toHaveLength(0);
    expect((await previewStock(fakeDb(), "s", { supplierId: "s2", rows, getAdmin: async () => ({}), env: {} })).error).toBe("no_brand");
    expect((await previewStock(fakeDb(), "s", { supplierId: "zz", rows, getAdmin: async () => ({}), env: {} })).error).toBe("not_found");
  });
  it("will not run while the switch is off", async () => {
    const out = await startStockRun(fakeDb({ on: false }), "s", { supplierId: "s1", rows, getAdmin: async () => ({}), env: {} });
    expect(out).toMatchObject({ ok: false, error: "switched_off" });
  });
  it("runs, logs, and refuses a read-only store without reading it", async () => {
    const db = fakeDb({ targets: [HUB, OTHER] });
    const store = fakeStore();
    const asked = [];
    const out = await startStockRun(db, "s", { supplierId: "s1", rows, actor: { name: "Sam" }, today: TODAY, wait: true, env: { READ_ONLY_SHOPS: OTHER }, getAdmin: async (shop) => { asked.push(shop); return { graphql: store.graphql }; } });
    expect(out.ok).toBe(true);
    expect(asked).toEqual([HUB]);
    const list = await listRuns(db, "s");
    const hub = list.find((r) => r.targetShop === HUB);
    const ro = list.find((r) => r.targetShop === OTHER);
    expect(hub).toMatchObject({ status: "done", by: "Sam", counts: { changed: 1 }, result: { quantities: 1 } });
    expect(ro).toMatchObject({ status: "failed", error: expect.stringMatching(/read-only/) });
  });
  it("tells onPlanned once which products did not match, with the supplier", async () => {
    const db = fakeDb({ targets: [HUB] });
    const store = fakeStore();
    const heard = [];
    await startStockRun(db, "s", { supplierId: "s1", rows, actor: { name: "Sam" }, today: TODAY, wait: true, env: {}, getAdmin: async () => ({ graphql: store.graphql }), onPlanned: (lists, sup) => heard.push([lists, sup.id]) });
    expect(heard).toHaveLength(1);
    expect(heard[0][0].notInShopify[0].code).toBe("NEW");
    expect(heard[0][0].notInList).toHaveLength(1);
    expect(heard[0][1]).toBe("s1");
  });
  it("marks a run that never finished as interrupted", async () => {
    const db = fakeDb();
    await db.stockRun.create({ data: { shop: "s", targetShop: HUB, brand: "B", vendors: "B" } });
    const later = new Date(Date.now() + 60 * 60 * 1000);
    expect((await listRuns(db, "s", later))[0].status).toBe("interrupted");
  });
});
