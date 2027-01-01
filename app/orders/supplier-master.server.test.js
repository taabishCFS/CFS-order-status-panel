import { describe, expect, it } from "vitest";
import { allDateLogs, dateLog, importMaster, listMaster, readPassword, saveMaster, saveReminderMonths } from "./supplier-master.server.js";

const KEY = "a".repeat(64);
const ENV = { MAIL_TOKEN_KEY: KEY };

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
    expect(db.masters.find((m) => m.legacyBrandId === 315)).toMatchObject({ stockSource: "online", stockFormat: "Scrape" });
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

  it("keeps website logins encrypted, never shows the password in the list, and refuses to save them without the key", async () => {
    const db = fakeDb();
    const made = await saveMaster(db, "s", null, { name: "Acme", loginUser: "me@acme.co", loginPassword: "s3cret!" }, sam, NOW, ENV);
    expect(made.ok).toBe(true);
    expect(db.masters[0].loginPassword).not.toContain("s3cret");
    expect(db.masters[0].loginUser).not.toContain("acme");
    expect(made.row).toMatchObject({ loginUser: "me@acme.co", hasPassword: true });
    expect(JSON.stringify(made.row)).not.toContain("s3cret");
    expect(JSON.stringify(await listMaster(db, "s", NOW, ENV))).not.toContain("s3cret");
    expect(await readPassword(db, "s", db.masters[0].id, ENV)).toEqual({ password: "s3cret!" });
    // a save with the password left blank keeps the old one
    await saveMaster(db, "s", db.masters[0].id, { name: "Acme", loginUser: "me@acme.co", loginPassword: "" }, sam, NOW, ENV);
    expect(await readPassword(db, "s", db.masters[0].id, ENV)).toEqual({ password: "s3cret!" });
    const refused = await saveMaster(db, "s", null, { name: "Other", loginPassword: "x" }, sam, NOW, {});
    expect(refused).toMatchObject({ ok: false, error: "no_key" });
    expect(db.masters).toHaveLength(1);
  });

  it("imports every column, encrypts the logins, and does not rewrite them when the sheet is imported again", async () => {
    const db = fakeDb();
    const rows = [{ line: 2, name: "Acme", brandId: "5", account: "Credit", delivery: "WHD", creditLimit: "5000", supplierEmail: "o@acme.co", address: "1 Road", contactNo: "0123", sdPercent: "0.05", markup: "0.8", loginUser: "u", loginPassword: "p", source: "Online", format: "Scrape" }];
    expect(await importMaster(db, "s", rows, sam, ENV)).toMatchObject({ created: 1, loginsSkipped: 0 });
    expect(db.masters[0]).toMatchObject({ account: "Credit", delivery: "WHD", creditLimit: "5000", supplierEmail: "o@acme.co", sdPercent: "0.05", markup: "0.8", stockFormat: "Scrape" });
    const sealed = db.masters[0].loginPassword;
    expect(sealed).not.toBe("p");
    expect(await importMaster(db, "s", rows, sam, ENV)).toMatchObject({ saved: 0, unchanged: 1 });
    expect(db.masters[0].loginPassword).toBe(sealed);
    expect(await importMaster(fakeDb(), "s", rows, sam, {})).toMatchObject({ loginsSkipped: 1 });
  });

  it("adds a supplier with every field, and refuses a name or Brand ID that is already there", async () => {
    const db = fakeDb();
    const form = { name: "New Brand", brandId: "900", deliveryTime: "5 Days", stockSource: "email", stockFormat: "Stock List", stockFrequency: "daily", priceDate: "2026-12-01", account: "Proforma", delivery: "WHD", creditLimit: "5000", supplierEmail: "o@nb.co", address: "1 Road\nTown", contactNo: "0123", sdPercent: "0.05", markup: "0.8", vendor: "Limelight; Actona", comments: "hi", loginUser: "u", loginPassword: "p" };
    const made = await saveMaster(db, "s", null, form, sam, NOW, ENV);
    expect(made.ok).toBe(true);
    expect(db.masters[0]).toMatchObject({ legacyBrandId: 900, name: "New Brand", address: "1 Road\nTown", markup: "0.8", vendor: "Limelight; Actona", stockFrequency: "daily" });
    expect(made.row).toMatchObject({ brandId: 900, hasPassword: true, loginUser: "u" });
    expect((await saveMaster(db, "s", null, { name: "new brand" }, sam, NOW, ENV)).message).toMatch(/already in the list/);
    expect((await saveMaster(db, "s", null, { name: "Other", brandId: "900" }, sam, NOW, ENV)).message).toMatch(/Brand ID 900/);
    expect((await saveMaster(db, "s", null, { name: "Bad", brandId: "abc" }, sam, NOW, ENV)).ok).toBe(false);
    expect(db.masters).toHaveLength(1);
    // editing never changes the Brand ID
    await saveMaster(db, "s", db.masters[0].id, { name: "New Brand", brandId: "5" }, sam, NOW, ENV);
    expect(db.masters[0].legacyBrandId).toBe(900);
  });

  it("removes a supplier without losing it, and lists the whole date history", async () => {
    const db = fakeDb();
    const { row } = await saveMaster(db, "s", null, { name: "Acme", priceDate: "2026-01-01" }, sam, NOW, ENV);
    const gone = await saveMaster(db, "s", row.id, { name: "Acme", active: false }, sam, NOW, ENV);
    expect(gone.row.active).toBe(false);
    expect(db.masters).toHaveLength(1);
    db.supplierDateLog.findMany = async () => db.logs.map((l) => ({ ...l }));
    db.supplierMaster.findMany = async () => db.masters.map((m) => ({ ...m }));
    expect((await allDateLogs(db, "s"))[0]).toMatchObject({ name: "Acme", kind: "price", newDate: "2026-01-01", by: "Sam" });
  });

  it("saves the reminder gap", async () => {
    const db = fakeDb();
    expect((await saveReminderMonths(db, "s", "6", sam)).months).toBe(6);
    expect((await listMaster(db, "s", NOW)).months).toBe(6);
    expect((await saveReminderMonths(db, "s", "0", sam)).ok).toBe(false);
  });
});
