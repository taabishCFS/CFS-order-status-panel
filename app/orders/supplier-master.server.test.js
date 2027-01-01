import { describe, expect, it } from "vitest";
import { dateLog, importMaster, listMaster, saveMaster, saveReminderMonths } from "./supplier-master.server.js";

function fakeDb(vendors = []) {
  let n = 0;
  const masters = [];
  const logs = [];
  const settings = [];
  const match = (row, where) => Object.entries(where).every(([k, v]) => row[k] === v);
  return {
    masters, logs,
    supplierMaster: {
      findMany: async ({ where }) => masters.filter((r) => match(r, where)).sort((a, b) => a.name.localeCompare(b.name)).map((r) => ({ ...r })),
      findFirst: async ({ where }) => { const r = masters.find((x) => match(x, where)); return r ? { ...r } : null; },
      create: async ({ data }) => { const r = { id: `m${++n}`, legacyBrandId: null, vendor: null, deliveryTime: null, website: null, comments: null, stockSource: "none", stockFrequency: "none", priceDate: null, priceNote: null, dataDate: null, dataNote: null, active: true, ...data }; masters.push(r); return r; },
      update: async ({ where, data }) => ({ ...Object.assign(masters.find((r) => r.id === where.id), data) }),
    },
    supplierDateLog: {
      create: async ({ data }) => { logs.push({ at: new Date(), ...data }); },
      findMany: async ({ where }) => logs.filter((l) => match(l, where)).reverse(),
    },
    shopVendor: { findMany: async () => vendors.map((name) => ({ name })) },
    shopSetting: {
      findFirst: async () => settings[0] ?? null,
      upsert: async ({ create, update }) => { if (settings[0]) Object.assign(settings[0], update); else settings.push({ ...create }); },
    },
  };
}
const NOW = new Date("2026-12-28T10:00:00Z");
const sam = { id: "1", name: "Sam" };

describe("supplier master", () => {
  it("imports a sheet, links a Shopify brand by name, and is safe to run again", async () => {
    const db = fakeDb(["Bluebone", "Actona Company"]);
    const rows = [
      { line: 2, name: "Bluebone (Bombay)", brandId: "291", priceLast: "2026-11-16", dataLast: "2026-09-02", frequency: "3 Times a Week", source: "Online", format: "Stock List" },
      { line: 3, name: "Beehive Furniture", brandId: "315", priceLast: "2026-05-26", frequency: "Daily", source: "Online", format: "Scrape" },
    ];
    const first = await importMaster(db, "s", rows, sam);
    expect(first).toMatchObject({ ok: true, saved: 2, created: 2, linked: 1, unchanged: 0 });
    expect(db.masters.find((m) => m.legacyBrandId === 291)).toMatchObject({ vendor: "Bluebone", stockSource: "online", stockFrequency: "three_weekly", priceDate: "2026-11-16" });
    expect(db.masters.find((m) => m.legacyBrandId === 315).stockSource).toBe("scrape");
    const again = await importMaster(db, "s", rows, sam);
    expect(again).toMatchObject({ saved: 0, created: 0, unchanged: 2 });
    expect(db.masters).toHaveLength(2);
  });

  it("lists suppliers with the next request dates and the reminder gap", async () => {
    const db = fakeDb(["Bluebone"]);
    await importMaster(db, "s", [{ line: 2, name: "Bluebone", brandId: "291", priceLast: "2026-09-01" }], sam);
    const out = await listMaster(db, "s", NOW);
    expect(out.months).toBe(4);
    expect(out.rows[0]).toMatchObject({ name: "Bluebone", price: { due: "2027-01-01", state: "soon" }, data: { state: "none" } });
    expect(out.vendors).toEqual(["Bluebone"]);
  });

  it("logs a date change with who made it, and moves the next request", async () => {
    const db = fakeDb();
    const { row } = await saveMaster(db, "s", null, { name: "Acme", priceDate: "2026-01-01" }, sam, NOW);
    expect(row.price.due).toBe("2026-05-01");
    const edited = await saveMaster(db, "s", row.id, { name: "Acme", priceDate: "2026-02-01" }, sam, NOW);
    expect(edited.row.price.due).toBe("2026-06-01");
    const log = await dateLog(db, "s", row.id);
    expect(log[0]).toMatchObject({ kind: "price", oldDate: "2026-01-01", newDate: "2026-02-01", by: "Sam" });
    const same = await saveMaster(db, "s", row.id, { name: "Acme", priceDate: "2026-02-01" }, sam, NOW);
    expect(same.ok).toBe(true);
    expect(await dateLog(db, "s", row.id)).toHaveLength(2);
  });

  it("refuses a bad choice and an unknown supplier", async () => {
    const db = fakeDb();
    expect((await saveMaster(db, "s", null, { name: "X", stockSource: "fax" }, sam)).ok).toBe(false);
    expect((await saveMaster(db, "s", "nope", { name: "X" }, sam)).error).toBe("not_found");
  });

  it("saves the reminder gap", async () => {
    const db = fakeDb();
    expect((await saveReminderMonths(db, "s", "6", sam)).months).toBe(6);
    expect((await listMaster(db, "s", NOW)).months).toBe(6);
    expect((await saveReminderMonths(db, "s", "0", sam)).ok).toBe(false);
  });
});
