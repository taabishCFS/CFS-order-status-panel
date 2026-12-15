import { describe, expect, it } from "vitest";
import { giveFirstStatus, runContainerJob, runFreeStockJob, writeLineStatuses } from "./auto-allocate.server.js";

// A small in-memory database holding just what the two jobs and the allocate functions read and write.
function fake({ lines = [], stock = [], containers = [], orders } = {}) {
  const s = { lines, stock: stock.map((x) => ({ ...x })), containers: containers.map((x) => ({ ...x })), fAlloc: [], cAlloc: [], n: 1 };
  s.orders = orders ?? [...new Set(lines.map((l) => l.orderId))].map((id, i) => ({ orderId: id, name: `#${1000 + i}`, createdAt: new Date(2026, 11, 1 + i), cancelledAt: null }));
  const db = {
    s,
    orderLine: {
      findMany: async ({ where }) => s.lines.filter((l) => (!where.lineStatusId || where.lineStatusId.in.includes(l.lineStatusId)) && l.quantity > 0 && (!where.orderId || (where.orderId.in ? where.orderId.in.includes(l.orderId) : where.orderId === l.orderId))),
      findFirst: async ({ where }) => s.lines.find((l) => l.lineId === where.lineId && l.orderId === where.orderId) ?? null,
    },
    order: {
      findMany: async ({ where }) => s.orders.filter((o) => where.orderId.in.includes(o.orderId)),
      findFirst: async ({ where }) => s.orders.find((o) => o.orderId === where.orderId) ?? null,
    },
    freeStock: {
      findMany: async () => s.stock.filter((x) => x.qty > 0 && x.itemType === "freeStock").map((x) => ({ ...x })),
      findFirst: async ({ where }) => s.stock.find((x) => x.id === where.id) ?? null,
      updateMany: async ({ where, data }) => { const r = s.stock.find((x) => x.id === where.id && x.qty >= where.qty.gte); if (!r) return { count: 0 }; r.qty -= data.qty.decrement; return { count: 1 }; },
    },
    freeStockAllocation: {
      findMany: async ({ where }) => s.fAlloc.filter((a) => (where.lineId.in ? where.lineId.in.includes(a.lineId) : a.lineId === where.lineId)),
      count: async ({ where }) => s.fAlloc.filter((a) => a.lineId === where.lineId).length,
      create: async ({ data }) => { s.fAlloc.push({ id: `fa${s.n++}`, ...data }); },
    },
    containerStock: {
      findMany: async () => s.containers.filter((x) => x.qty > 0).map((x) => ({ ...x })),
      findFirst: async ({ where }) => s.containers.find((x) => x.id === where.id) ?? null,
      updateMany: async ({ where, data }) => { const r = s.containers.find((x) => x.id === where.id && x.qty >= where.qty.gte); if (!r) return { count: 0 }; r.qty -= data.qty.decrement; return { count: 1 }; },
    },
    containerAllocation: {
      findMany: async ({ where }) => s.cAlloc.filter((a) => (where.lineId.in ? where.lineId.in.includes(a.lineId) : a.lineId === where.lineId)).map((a) => ({ ...a, containerStock: s.containers.find((c) => c.id === a.containerStockId) })),
      count: async ({ where }) => s.cAlloc.filter((a) => a.lineId === where.lineId).length,
      create: async ({ data }) => { s.cAlloc.push({ id: `ca${s.n++}`, ...data }); },
    },
    freeStockAllocationCount: 0,
    $transaction: async (fn) => fn(db),
  };
  return db;
}
const L = (o = {}) => ({ shop: "s", orderId: "O1", lineId: "L1", sku: "BED-1", vendor: "Actona", title: "Bed", quantity: 2, lineStatusId: 3, ...o });
const FS = (o = {}) => ({ id: "f1", shop: "s", itemType: "freeStock", brand: "Actona", productCode: "bed-1", productName: "Bed", qty: 5, seq: 1, warehouseCode: null, costMinor: 1000, createdAt: new Date("2026-01-01"), ...o });
const CS = (o = {}) => ({ id: "c1", shop: "s", itemVendor: "HUMZ", containerNo: "9", productCode: "BED-1", qty: 5, expectedDate: new Date("2026-11-01T12:00:00Z"), costMinor: 8100, seq: 1, createdAt: new Date("2026-01-01"), ...o });

// Records the status saves instead of calling Shopify.
function statusDeps() {
  const saved = [];
  return { saved, deps: { load: async () => ({ state: { history: [], lines: {} }, digest: "d" }), commit: async (_o, _cur, next) => { saved.push(next); return { ok: true }; }, sync: async () => {}, newId: (() => { let i = 0; return () => `e${i++}`; })(), now: () => "2026-12-05T10:00:00Z" } };
}

describe("free stock job", () => {
  it("gives stock, lowers it, and sets Allocated From Stock (43) with a reason in the history", async () => {
    const db = fake({ lines: [L()], stock: [FS()] });
    const { saved, deps } = statusDeps();
    const r = await runFreeStockJob(db, { shop: "s", graphql: null, deps });
    expect(r).toMatchObject({ looked: 1, allocated: 1, errors: [] });
    expect(db.s.fAlloc).toHaveLength(1);
    expect(db.s.fAlloc[0]).toMatchObject({ qty: 2, addedByName: "FreeStock Auto" });
    expect(db.s.stock[0].qty).toBe(3);
    expect(saved[0].lines.L1.statusId).toBe(43);
    expect(saved[0].history[0]).toMatchObject({ note: expect.stringContaining("Fully allocated"), by: { name: "FreeStock Auto" } });
  });
  it("short stock: Part Order In Stock (5)", async () => {
    const db = fake({ lines: [L({ quantity: 4 })], stock: [FS({ qty: 1 })] });
    const { saved, deps } = statusDeps();
    expect(await runFreeStockJob(db, { shop: "s", graphql: null, deps })).toMatchObject({ partial: 1 });
    expect(saved[0].lines.L1.statusId).toBe(5);
  });
  it("no stock: nothing written, no status change", async () => {
    const db = fake({ lines: [L()], stock: [] });
    const { saved, deps } = statusDeps();
    expect(await runFreeStockJob(db, { shop: "s", graphql: null, deps })).toMatchObject({ nostock: 1 });
    expect(saved).toHaveLength(0);
  });
  it("a dry run changes nothing", async () => {
    const db = fake({ lines: [L()], stock: [FS()] });
    const { saved, deps } = statusDeps();
    const r = await runFreeStockJob(db, { shop: "s", graphql: null, dryRun: true, deps });
    expect(r.allocated).toBe(1);
    expect(db.s.fAlloc).toHaveLength(0);
    expect(db.s.stock[0].qty).toBe(5);
    expect(saved).toHaveLength(0);
  });
  it("HUMZ lines are left to the container job; a line already at 43 is skipped quietly", async () => {
    const db = fake({ lines: [L({ vendor: "HUMZ" }), L({ lineId: "L2", orderId: "O2", lineStatusId: 43 })], stock: [FS()] });
    db.s.fAlloc.push({ id: "x", lineId: "L2", qty: 2 });
    const { saved, deps } = statusDeps();
    const r = await runFreeStockJob(db, { shop: "s", graphql: null, deps });
    expect(r.looked).toBe(1);
    expect(saved).toHaveLength(0);
  });
});

describe("container job", () => {
  it("with orderIds, only looks at those orders (Process Order)", async () => {
    const db = fake({ lines: [L({ vendor: "HUMZ" }), L({ vendor: "HUMZ", orderId: "O2", lineId: "L2" })], containers: [CS({ qty: 5 })] });
    const { deps } = statusDeps();
    const r = await runContainerJob(db, { shop: "s", graphql: null, now: new Date("2026-12-05T10:00:00Z"), orderIds: ["O2"], deps });
    expect(r.looked).toBe(1);
    expect(db.s.cAlloc.map((a) => a.lineId)).toEqual(["L2"]);
  });
  const humz = (o = {}) => L({ vendor: "HUMZ", ...o });
  it("arrived container: gives stock and sets 43", async () => {
    const db = fake({ lines: [humz()], containers: [CS()] });
    const { saved, deps } = statusDeps();
    const r = await runContainerJob(db, { shop: "s", graphql: null, now: new Date("2026-12-05T10:00:00Z"), deps });
    expect(r).toMatchObject({ allocated: 1, errors: [] });
    expect(db.s.cAlloc[0]).toMatchObject({ qty: 2, addedByName: "Container Auto" });
    expect(saved[0].lines.L1.statusId).toBe(43);
  });
  it("container still to arrive: Container Stock (40)", async () => {
    const db = fake({ lines: [humz()], containers: [CS({ expectedDate: new Date("2027-02-01T12:00:00Z") })] });
    const { saved, deps } = statusDeps();
    await runContainerJob(db, { shop: "s", graphql: null, now: new Date("2026-12-05T10:00:00Z"), deps });
    expect(saved[0].lines.L1.statusId).toBe(40);
  });
  it("no container stock: Due In Stock (57)", async () => {
    const db = fake({ lines: [humz()], containers: [] });
    const { saved, deps } = statusDeps();
    expect(await runContainerJob(db, { shop: "s", graphql: null, deps })).toMatchObject({ nostock: 1 });
    expect(saved[0].lines.L1.statusId).toBe(57);
  });
  it("non-HUMZ lines are ignored", async () => {
    const db = fake({ lines: [L()], containers: [CS()] });
    expect(await runContainerJob(db, { shop: "s", graphql: null, deps: statusDeps().deps })).toMatchObject({ looked: 0 });
  });
});

describe("writeLineStatuses", () => {
  it("writes no repeat entry when the line is already at that status", async () => {
    const { saved, deps } = statusDeps();
    deps.load = async () => ({ state: { history: [], lines: { L1: { statusId: 43 } } }, digest: "d" });
    const db = fake({ lines: [L()] });
    expect(await writeLineStatuses(db, { shop: "s", graphql: null, orderId: "O1", changes: [{ lineId: "L1", statusId: 43, reason: "x" }], actor: { id: null, name: "A", source: "self-declared" }, deps })).toEqual({ ok: true, changed: 0 });
    expect(saved).toHaveLength(0);
  });
  it("tries once more when the order changed meanwhile, then gives up", async () => {
    const { deps } = statusDeps();
    let tries = 0;
    deps.commit = async () => { tries++; return { ok: false, reason: "stale", message: "stale" }; };
    const db = fake({ lines: [L()] });
    const r = await writeLineStatuses(db, { shop: "s", graphql: null, orderId: "O1", changes: [{ lineId: "L1", statusId: 43, reason: "x" }], actor: { id: null, name: "A", source: "self-declared" }, deps });
    expect(r.ok).toBe(false);
    expect(tries).toBe(2);
  });
});

describe("giveFirstStatus", () => {
  it("gives Payment Process (1) to lines with no status and leaves the others alone", async () => {
    const { saved, deps } = statusDeps();
    const db = fake({ lines: [L({ lineStatusId: null }), L({ lineId: "L2", lineStatusId: 3 })] });
    db.orderLine.findMany = async () => [{ lineId: "L1" }]; // what the real query returns for lineStatusId: null
    expect(await giveFirstStatus(db, { shop: "s", graphql: null, orderId: "O1", deps })).toBe(1);
    expect(saved[0].lines.L1.statusId).toBe(1);
    expect(saved[0].lines.L2).toBeUndefined();
    expect(saved[0].history[0]).toMatchObject({ note: "New order: first status", by: { name: "New Order" } });
  });
  it("does nothing when every line already has a status", async () => {
    const { saved, deps } = statusDeps();
    const db = fake({ lines: [L()] });
    db.orderLine.findMany = async () => [];
    expect(await giveFirstStatus(db, { shop: "s", graphql: null, orderId: "O1", deps })).toBe(0);
    expect(saved).toHaveLength(0);
  });
});
