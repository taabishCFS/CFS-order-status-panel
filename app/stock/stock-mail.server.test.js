import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { pollStockMail } from "./stock-imap.server.js";
import {
  addMailbox, addUploadedFile, assignFile, claimGmailMessage, fileMail, fileRows, ignoreFile, listInbox, loadMailSettings, loadOldToolMappings, mailboxPassword, markUsed, openFile, purgeOld,
  removeMailbox, saveMailSwitch, saveMailWords, saveSupplierMailRules, stockMailContext,
} from "./stock-mail.server.js";

const SHOP = "hub.myshopify.com";
const KEY = "a".repeat(64);
const ENV = { MAIL_TOKEN_KEY: KEY };
const NOW = new Date("2027-01-05T10:00:00Z");

// A tiny in-memory table: equality filters, { lt } on dates, and the calls the module uses.
function table(rows = [], { unique } = {}) {
  let n = 0;
  const ok = (row, where = {}) => Object.entries(where).every(([k, v]) => {
    if (v && typeof v === "object" && !(v instanceof Date)) return "lt" in v ? row[k] < v.lt : true;
    return row[k] === v;
  });
  const pick = (row, select) => (select ? Object.fromEntries(Object.keys(select).map((k) => [k, row[k]])) : row);
  return {
    rows,
    findFirst: async ({ where, select } = {}) => { const r = rows.find((x) => ok(x, where)); return r ? pick(r, select) : null; },
    findMany: async ({ where, select, take } = {}) => rows.filter((x) => ok(x, where)).slice(0, take ?? 1e9).map((r) => pick(r, select)),
    create: async ({ data }) => { const r = { id: `id${++n}`, createdAt: new Date(), ...data }; rows.push(r); return r; },
    update: async ({ where, data }) => Object.assign(rows.find((x) => ok(x, where)), data),
    updateMany: async ({ where, data }) => { const hit = rows.filter((x) => ok(x, where)); hit.forEach((r) => Object.assign(r, data)); return { count: hit.length }; },
    deleteMany: async ({ where }) => { const hit = rows.filter((x) => ok(x, where)); hit.forEach((r) => rows.splice(rows.indexOf(r), 1)); return { count: hit.length }; },
    upsert: async ({ where, create, update }) => {
      const key = unique ? where[unique] : where;
      const r = rows.find((x) => ok(x, key));
      if (r) return Object.assign(r, update);
      const made = { id: `id${++n}`, createdAt: new Date(), ...create }; rows.push(made); return made;
    },
  };
}

const supplier = (o) => ({ shop: SHOP, active: true, stockSenders: null, supplierEmail: null, stockSubject: null, stockMapping: null, stockSpecial: false, stockSource: "email", legacyBrandId: null, ...o });
function fakeDb({ on = true, suppliers } = {}) {
  return {
    shopSetting: table([{ shop: SHOP, stockMailOn: on }]),
    supplierMaster: table(suppliers ?? [supplier({ id: "lime", name: "Limelight", supplierEmail: "stock@limelight.co.uk", legacyBrandId: 28 }), supplier({ id: "jb", name: "Julian Bowen", legacyBrandId: 29, stockSenders: "@julianbowen.com" })]),
    stockMailbox: table([], { unique: "shop_address" }),
    stockMailFile: table(),
  };
}
const csv = (text) => Buffer.from(text);
async function xlsx(rows, sheet = "Stock") {
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet("Cover").addRow(["Hello"]);
  const ws = wb.addWorksheet(sheet);
  rows.forEach((r) => ws.addRow(r));
  return Buffer.from(await wb.xlsx.writeBuffer());
}
const mail = (o = {}) => ({ messageId: "<m1@x>", from: "Stock <stock@limelight.co.uk>", subject: "Stock list", receivedAt: new Date("2027-01-05T09:00:00Z"), attachments: [{ filename: "stock.csv", content: csv("SKU,Qty\nA1,5\n") }], ...o });

describe("keeping stock mail", () => {
  it("keeps nothing while the switch is off", async () => {
    expect(await stockMailContext(fakeDb({ on: false }), SHOP)).toBeNull();
    expect((await stockMailContext(fakeDb(), SHOP)).suppliers).toHaveLength(2);
  });
  it("stores a known supplier's attachment once, and skips the same message again", async () => {
    const db = fakeDb();
    const ctx = await stockMailContext(db, SHOP);
    expect(await fileMail(db, SHOP, mail(), ctx, { mailbox: "ffosdata@gmail.com", now: NOW })).toEqual({ handled: true, stored: 1, duplicate: 0 });
    expect(db.stockMailFile.rows[0]).toMatchObject({ supplierId: "lime", status: "new", kind: "csv", fromAddr: "stock@limelight.co.uk", filename: "stock.csv", size: 13 });
    expect(await fileMail(db, SHOP, mail(), ctx, { mailbox: "ffosdata@gmail.com" })).toEqual({ handled: true, stored: 0, duplicate: 1 });
    expect(db.stockMailFile.rows).toHaveLength(1);
  });
  it("leaves ordinary mail alone: no supplier, no stock-list attachment, or too big", async () => {
    const db = fakeDb();
    const ctx = await stockMailContext(db, SHOP);
    expect((await fileMail(db, SHOP, mail({ from: "customer@gmail.com" }), ctx, { mailbox: "m" })).handled).toBe(false);
    expect((await fileMail(db, SHOP, mail({ attachments: [{ filename: "logo.png", content: csv("x") }] }), ctx, { mailbox: "m" })).handled).toBe(false);
    expect((await fileMail(db, SHOP, mail({ attachments: [{ filename: "big.csv", content: Buffer.alloc(9 * 1024 * 1024) }] }), ctx, { mailbox: "m" })).handled).toBe(false);
    expect(db.stockMailFile.rows).toHaveLength(0);
  });
  it("in a stock-only mailbox keeps an unknown sender's file as unmatched", async () => {
    const db = fakeDb();
    const ctx = await stockMailContext(db, SHOP);
    await fileMail(db, SHOP, mail({ from: "new@supplier.com" }), ctx, { mailbox: "ffos", claimUnmatched: true });
    expect(db.stockMailFile.rows[0]).toMatchObject({ supplierId: null, status: "unmatched", fromAddr: "new@supplier.com" });
  });
  it("takes a supplier's mail from Gmail, fetching the attachment only then", async () => {
    const db = fakeDb();
    const ctx = await stockMailContext(db, SHOP);
    let fetched = 0;
    const gmail = (from) => ({ id: "g1", internalDate: String(NOW.getTime()), payload: { headers: [{ name: "From", value: from }, { name: "Subject", value: "Stock" }], parts: [{ filename: "s.csv", body: { attachmentId: "AT1" } }] } });
    const fetchAttachment = async () => { fetched += 1; return csv("SKU,Qty\nA1,1\n"); };
    expect((await claimGmailMessage(db, SHOP, gmail("someone@else.com"), ctx, fetchAttachment, { mailbox: "support@cfs" })).handled).toBe(false);
    expect(fetched).toBe(0);
    const done = await claimGmailMessage(db, SHOP, gmail("stock@limelight.co.uk"), ctx, fetchAttachment, { mailbox: "support@cfs" });
    expect(done).toMatchObject({ handled: true, stored: 1 });
    expect(fetched).toBe(1);
    expect(db.stockMailFile.rows[0]).toMatchObject({ mailbox: "support@cfs", supplierId: "lime", messageId: "g1" });
  });
});

describe("the inbox", () => {
  async function withFiles() {
    const db = fakeDb();
    const ctx = await stockMailContext(db, SHOP);
    await fileMail(db, SHOP, mail(), ctx, { mailbox: "m", claimUnmatched: true });
    await fileMail(db, SHOP, mail({ messageId: "<m2>", from: "new@supplier.com", attachments: [{ filename: "a.csv", content: csv("SKU,Qty\n") }, { filename: "b.csv", content: csv("SKU,Qty\n") }] }), ctx, { mailbox: "m", claimUnmatched: true });
    await fileMail(db, SHOP, mail({ messageId: "<m3>", from: "x@julianbowen.com", attachments: [{ filename: "jb.pdf", content: csv("%PDF") }] }), ctx, { mailbox: "m", claimUnmatched: true });
    return db;
  }
  it("lists each file with its state and no content", async () => {
    const db = await withFiles();
    const inbox = await listInbox(db, SHOP);
    const by = Object.fromEntries(inbox.files.map((f) => [f.filename, f.state]));
    expect(by).toEqual({ "stock.csv": "ready", "a.csv": "unmatched", "b.csv": "unmatched", "jb.pdf": "converter" });
    expect(inbox.files[0].content).toBeUndefined();
    expect(inbox.suppliers.map((s) => s.name)).toEqual(expect.arrayContaining(["Limelight", "Julian Bowen"]));
  });
  it("assigns an unmatched file, remembers the sender and moves its siblings", async () => {
    const db = await withFiles();
    const file = db.stockMailFile.rows.find((f) => f.filename === "a.csv");
    expect(await assignFile(db, SHOP, file.id, "lime")).toEqual({ ok: true, moved: 2 });
    expect(db.stockMailFile.rows.filter((f) => f.supplierId === "lime")).toHaveLength(3);
    expect(db.supplierMaster.rows.find((s) => s.id === "lime").stockSenders).toBe("stock@limelight.co.uk; new@supplier.com");
    // next mail from the new sender is now recognised
    const ctx = await stockMailContext(db, SHOP);
    expect((await fileMail(db, SHOP, mail({ messageId: "<m9>", from: "new@supplier.com" }), ctx, { mailbox: "m" })).handled).toBe(true);
    expect((await assignFile(db, SHOP, "nope", "lime")).ok).toBe(false);
  });
  it("ignores a file and marks one used", async () => {
    const db = await withFiles();
    const f = db.stockMailFile.rows[0];
    expect((await ignoreFile(db, SHOP, f.id)).ok).toBe(true);
    expect(db.stockMailFile.rows[0].status).toBe("ignored");
    await markUsed(db, SHOP, f.id, { name: "Sam" }, NOW);
    expect(db.stockMailFile.rows[0]).toMatchObject({ status: "used", usedByName: "Sam", usedAt: NOW });
    expect((await ignoreFile(db, SHOP, "nope")).ok).toBe(false);
  });
  it("deletes files older than 90 days", async () => {
    const db = await withFiles();
    db.stockMailFile.rows[0].receivedAt = new Date("2026-08-01T00:00:00Z");
    expect(await purgeOld(db, SHOP, NOW)).toBe(1);
    expect(db.stockMailFile.rows).toHaveLength(3);
  });
});

describe("reading a file with its column mapping", () => {
  async function one(content, filename, sup = {}) {
    const db = fakeDb({ suppliers: [supplier({ id: "lime", name: "Limelight", supplierEmail: "stock@limelight.co.uk", ...sup })] });
    const ctx = await stockMailContext(db, SHOP);
    await fileMail(db, SHOP, mail({ attachments: [{ filename, content }] }), ctx, { mailbox: "m" });
    return { db, id: db.stockMailFile.rows[0].id };
  }
  it("auto-detects the columns when none are saved", async () => {
    const { db, id } = await one(csv("Item No,Free Stock,Due Date\nA1,5,\nB2,0,01/03/2027\n"), "s.csv");
    const out = await openFile(db, SHOP, id);
    expect(out).toMatchObject({ ok: true, source: "auto", rows: 2, total: 2, mapping: { code: "Item No", onHand: "Free Stock", nextDate: "Due Date" } });
    expect(out.stockRows).toEqual([{ code: "A1", onHand: "5", nextDate: "", status: "" }, { code: "B2", onHand: "0", nextDate: "01/03/2027", status: "" }]);
  });
  it("uses the supplier's saved mapping, and a mapping chosen on the page over it", async () => {
    const { db, id } = await one(csv("PartNo,AvalStock,Other\nA1,5,9\n"), "s.csv", { stockMapping: { code: "PartNo", onHand: "AvalStock", status: "", nextDate: "" } });
    expect(await openFile(db, SHOP, id)).toMatchObject({ source: "saved", stockRows: [{ code: "A1", onHand: "5" }] });
    expect(await openFile(db, SHOP, id, { code: "PartNo", onHand: "Other" })).toMatchObject({ source: "chosen", stockRows: [{ code: "A1", onHand: "9" }] });
  });
  it("reads an Excel workbook (the sheet with the rows) and turns dates into YYYY-MM-DD", async () => {
    const bytes = await xlsx([["SKU", "Qty", "ETA"], ["A1", 4, new Date("2027-03-01T00:00:00Z")], ["B2", 0, ""]]);
    const { db, id } = await one(bytes, "s.xlsx");
    const out = await openFile(db, SHOP, id);
    expect(out).toMatchObject({ ok: true, rows: 2 });
    expect(out.stockRows[0]).toEqual({ code: "A1", onHand: "4", nextDate: "2027-03-01", status: "" });
  });
  it("says what is wrong instead of guessing", async () => {
    const wrong = await one(csv("PartNo,Qty\nA1,5\n"), "s.csv", { stockMapping: { code: "SKU", onHand: "Qty", status: "", nextDate: "" } });
    expect((await fileRows(wrong.db, SHOP, wrong.id))).toMatchObject({ ok: false, error: "bad_mapping" });
    const none = await one(csv("Colour,Price\nred,1\n"), "s.csv");
    expect(await openFile(none.db, SHOP, none.id)).toMatchObject({ ok: true, source: "none", rows: 0 });
    expect((await fileRows(none.db, SHOP, none.id)).ok).toBe(false);
    const xls = await one(Buffer.from("x"), "old.xls");
    expect(await openFile(xls.db, SHOP, xls.id)).toMatchObject({ ok: false, error: "unreadable", message: expect.stringMatching(/\.xls/) });
    const pdf = await one(Buffer.from("%PDF"), "p.pdf");
    expect((await openFile(pdf.db, SHOP, pdf.id)).message).toMatch(/PDF/);
    expect((await openFile(none.db, SHOP, "nope")).error).toBe("not_found");
  });
  it("gives the rows and the supplier for the Stock update", async () => {
    const { db, id } = await one(csv("SKU,Qty\nA1,5\n"), "s.csv");
    expect(await fileRows(db, SHOP, id)).toEqual({ ok: true, rows: [{ code: "A1", onHand: "5", nextDate: "", status: "" }], supplierId: "lime", filename: "s.csv" });
  });
});

describe("mapping and sender rules", () => {
  it("saves a mapping only with a product code and a stock or status column", async () => {
    const db = fakeDb();
    expect((await saveSupplierMailRules(db, SHOP, "lime", { mapping: { onHand: "Qty" } })).message).toMatch(/Product code/);
    expect((await saveSupplierMailRules(db, SHOP, "lime", { mapping: { code: "SKU" } })).message).toMatch(/on hand/);
    expect((await saveSupplierMailRules(db, SHOP, "lime", { mapping: { code: "SKU", onHand: "Qty" }, senders: " a@b.com ", subject: "stock", special: true })).ok).toBe(true);
    expect(db.supplierMaster.rows[0]).toMatchObject({ stockMapping: { code: "SKU", onHand: "Qty", status: "", nextDate: "" }, stockSenders: "a@b.com", stockSubject: "stock", stockSpecial: true });
    await saveSupplierMailRules(db, SHOP, "lime", { mapping: null, senders: "" });
    expect(db.supplierMaster.rows[0]).toMatchObject({ stockMapping: null, stockSenders: null });
    expect((await saveSupplierMailRules(db, SHOP, "nope", {})).ok).toBe(false);
  });
  it("loads the old tool's mappings into suppliers that have none, and flags the special brands", async () => {
    const db = fakeDb({ suppliers: [
      supplier({ id: "jb", name: "Julian Bowen", legacyBrandId: 29 }),
      supplier({ id: "done", name: "Limelight", legacyBrandId: 28, stockMapping: { code: "Mine", onHand: "Mine2", status: "", nextDate: "" } }),
      supplier({ id: "cl", name: "Country Living", legacyBrandId: 130 }),
      supplier({ id: "none", name: "Unknown", legacyBrandId: 9999 }),
    ] });
    expect(await loadOldToolMappings(db, SHOP)).toEqual({ ok: true, mapped: 1, special: 1 });
    const by = Object.fromEntries(db.supplierMaster.rows.map((s) => [s.id, s]));
    expect(by.jb.stockMapping).toEqual({ code: "JB Code", onHand: "Quantity On Hand", status: "", nextDate: "Next Availability Date" });
    expect(by.done.stockMapping.code).toBe("Mine"); // never overwritten
    expect(by.cl).toMatchObject({ stockSpecial: true, stockMapping: null });
    expect(by.none.stockMapping).toBeNull();
    expect(await loadOldToolMappings(db, SHOP)).toEqual({ ok: true, mapped: 0, special: 0 });
  });
});

describe("stock mailboxes and the switch", () => {
  it("keeps the app password encrypted and never lists it", async () => {
    const db = fakeDb();
    expect((await addMailbox(db, SHOP, { address: "ffosdata@gmail.com", password: "abcd efgh ijkl mnop" }, {})).error).toBe("no_key");
    expect((await addMailbox(db, SHOP, { address: "nope", password: "x" }, ENV)).error).toBe("bad_request");
    expect((await addMailbox(db, SHOP, { address: "ffosdata@gmail.com", password: " " }, ENV)).error).toBe("bad_request");
    expect((await addMailbox(db, SHOP, { address: "FFOSdata@gmail.com", password: "abcd efgh ijkl mnop" }, ENV, NOW)).ok).toBe(true);
    const box = db.stockMailbox.rows[0];
    expect(box).toMatchObject({ address: "ffosdata@gmail.com", host: "imap.gmail.com", lastPolledAt: NOW });
    expect(box.passwordEnc).not.toContain("abcd");
    expect(mailboxPassword(box, ENV)).toBe("abcdefghijklmnop");
    const settings = await loadMailSettings(db, SHOP, ENV);
    expect(JSON.stringify(settings)).not.toMatch(/passwordEnc|abcd/);
    expect(settings).toMatchObject({ on: true, canStoreSecrets: true, mailboxes: [{ address: "ffosdata@gmail.com" }] });
    expect((await removeMailbox(db, SHOP, box.id)).ok).toBe(true);
    expect((await removeMailbox(db, SHOP, box.id)).ok).toBe(false);
  });
  it("starts the clock when the switch is turned on", async () => {
    const db = fakeDb({ on: false });
    await addMailbox(db, SHOP, { address: "ffosdata@gmail.com", password: "p" }, ENV, new Date("2026-12-01T00:00:00Z"));
    await saveMailSwitch(db, SHOP, true, { name: "Sam" }, NOW);
    expect(db.shopSetting.rows[0].stockMailOn).toBe(true);
    expect(db.stockMailbox.rows[0].lastPolledAt).toEqual(NOW);
    await saveMailSwitch(db, SHOP, false, { name: "Sam" }, new Date("2027-02-01T00:00:00Z"));
    expect(db.stockMailbox.rows[0].lastPolledAt).toEqual(NOW);
  });
});

describe("reading the IMAP mailboxes", () => {
  it("does nothing while off, and keeps what the client returns while on", async () => {
    const off = fakeDb({ on: false });
    expect(await pollStockMail(off, SHOP, { fetcher: async () => { throw new Error("must not be called"); } })).toMatchObject({ off: true });
    const db = fakeDb();
    await addMailbox(db, SHOP, { address: "ffosdata@gmail.com", password: "secret pass" }, ENV, new Date("2027-01-05T08:00:00Z"));
    const calls = [];
    const fetcher = async (box, password, since) => {
      calls.push({ address: box.address, password, since });
      return [mail(), mail({ messageId: "<m2>", from: "new@supplier.com", attachments: [{ filename: "n.csv", content: csv("SKU,Qty\n") }] })];
    };
    const out = await pollStockMail(db, SHOP, { env: ENV, now: NOW, fetcher });
    expect(out.mailboxes).toEqual([{ address: "ffosdata@gmail.com", read: 2, stored: 2, unmatched: 1 }]);
    expect(calls[0]).toMatchObject({ address: "ffosdata@gmail.com", password: "secretpass" });
    expect(calls[0].since.getTime()).toBe(new Date("2027-01-05T06:00:00Z").getTime()); // a little before the last read
    expect(db.stockMailbox.rows[0]).toMatchObject({ lastPolledAt: NOW, lastError: null });
    expect(db.stockMailFile.rows.map((f) => f.status).sort()).toEqual(["new", "unmatched"]);
    await pollStockMail(db, SHOP, { env: ENV, now: NOW, fetcher }); // the same mail again adds nothing
    expect(db.stockMailFile.rows).toHaveLength(2);
  });
  it("records a login failure on the mailbox and carries on", async () => {
    const db = fakeDb();
    await addMailbox(db, SHOP, { address: "ffosdata@gmail.com", password: "p" }, ENV, NOW);
    const out = await pollStockMail(db, SHOP, { env: ENV, now: NOW, fetcher: async () => { const e = new Error("Command failed"); e.responseText = "Invalid credentials (Failure)"; throw e; } });
    expect(out.mailboxes[0]).toEqual({ address: "ffosdata@gmail.com", error: "Invalid credentials (Failure)" });
    expect(db.stockMailbox.rows[0].lastError).toBe("Invalid credentials (Failure)");
  });
});

describe("stock mail recognised by words", () => {
  const named = () => fakeDb({ suppliers: [supplier({ id: "lime", name: "Limelight Beds", vendor: "Limelight", legacyBrandId: 28 }), supplier({ id: "jb", name: "Julian Bowen Furniture", legacyBrandId: 29 })] });
  const unknownSender = (o = {}) => mail({ from: "Jo <jo@somewhere.com>", subject: "Limelight stock 5 Jan", ...o });
  it("in a support mailbox keeps a guess but leaves the mail to become a ticket", async () => {
    const db = named();
    const ctx = await stockMailContext(db, SHOP);
    const done = await fileMail(db, SHOP, unknownSender(), ctx, { mailbox: "support" });
    expect(done).toEqual({ handled: false, stored: 1, duplicate: 0 });
    expect(db.stockMailFile.rows[0]).toMatchObject({ supplierId: "lime", status: "guess", note: expect.stringMatching(/Guessed from "limelight"/) });
    const none = await fileMail(db, SHOP, unknownSender({ messageId: "<m2>", subject: "Hello there" }), ctx, { mailbox: "support" });
    expect(none).toEqual({ handled: false, stored: 0, duplicate: 0 }); // a supplier name without a stock word is just mail
    const noName = await fileMail(db, SHOP, unknownSender({ messageId: "<m3>", subject: "Stock list" }), ctx, { mailbox: "support" });
    expect(noName.stored).toBe(0);
    expect(db.stockMailFile.rows).toHaveLength(1);
  });
  it("in a stock-only mailbox takes the mail either way", async () => {
    const db = named();
    const ctx = await stockMailContext(db, SHOP);
    expect(await fileMail(db, SHOP, unknownSender(), ctx, { mailbox: "ffos", claimUnmatched: true })).toMatchObject({ handled: true, stored: 1 });
    expect((await listInbox(db, SHOP)).files[0]).toMatchObject({ state: "guess", supplier: "Limelight Beds" });
  });
  it("confirming a guess makes the sender known from then on", async () => {
    const db = named();
    const ctx = await stockMailContext(db, SHOP);
    await fileMail(db, SHOP, unknownSender(), ctx, { mailbox: "support" });
    const id = db.stockMailFile.rows[0].id;
    expect(await assignFile(db, SHOP, id, "lime")).toEqual({ ok: true, moved: 1 });
    expect(db.stockMailFile.rows[0]).toMatchObject({ status: "new", note: null });
    expect(db.supplierMaster.rows.find((s) => s.id === "lime").stockSenders).toBe("jo@somewhere.com");
    const again = await fileMail(db, SHOP, unknownSender({ messageId: "<m9>", subject: "Weekly list" }), await stockMailContext(db, SHOP), { mailbox: "support" });
    expect(again).toMatchObject({ handled: true, stored: 1 });
    expect(db.stockMailFile.rows[1].status).toBe("new");
  });
  it("uses the words the team saved", async () => {
    const db = named();
    expect(await saveMailWords(db, SHOP, " Lagerbestand, Stock Levels ", { name: "Sam" })).toEqual({ ok: true, words: "lagerbestand, stock levels" });
    const ctx = await stockMailContext(db, SHOP);
    expect(ctx.words).toEqual(["lagerbestand", "stock levels"]);
    expect((await fileMail(db, SHOP, unknownSender({ subject: "Limelight stock" }), ctx, { mailbox: "s" })).stored).toBe(0); // "stock" alone is no longer a word
    expect((await fileMail(db, SHOP, unknownSender({ messageId: "<m2>", subject: "Limelight Lagerbestand" }), ctx, { mailbox: "s" })).stored).toBe(1);
    expect((await saveMailWords(db, SHOP, "", { name: "Sam" })).words).toBe("stock, inventory, availability");
    expect((await loadMailSettings(db, SHOP, ENV)).words).toBe("stock, inventory, availability");
  });
});

describe("stock mail recognised by file name", () => {
  it("learns the file name start when a guess is confirmed and then recognises a new sender", async () => {
    const db = fakeDb({ suppliers: [supplier({ id: "kay", name: "Kaydian", legacyBrandId: 5 })] });
    const ctx = await stockMailContext(db, SHOP);
    const first = mail({ from: "Info <info@kaydian.co.uk>", subject: "Daily", attachments: [{ ...mail().attachments[0], filename: "Kaydian-Stock-14150-20270101.csv" }] });
    await fileMail(db, SHOP, first, ctx, { mailbox: "s", claimUnmatched: true });
    expect(db.stockMailFile.rows[0].status).toBe("guess"); // the name Kaydian is in the file name, but a stock word is too
    await assignFile(db, SHOP, db.stockMailFile.rows[0].id, "kay");
    expect(db.supplierMaster.rows[0].stockFiles).toBe("kaydian-stock");
    const other = mail({ messageId: "<m2>", from: "Sales <sales@kaydian-group.com>", subject: "Hello", attachments: [{ ...mail().attachments[0], filename: "Kaydian-Stock-14150-20270102.csv" }] });
    const done = await fileMail(db, SHOP, other, await stockMailContext(db, SHOP), { mailbox: "support" });
    expect(done).toEqual({ handled: false, stored: 1, duplicate: 0 }); // a guess: still a ticket
    expect(db.stockMailFile.rows[1]).toMatchObject({ supplierId: "kay", status: "guess", note: expect.stringMatching(/file name/) });
    expect((await saveSupplierMailRules(db, SHOP, "kay", { files: " Kaydian-Stock ; Kaydian-Daily" })).ok).toBe(true);
    expect(db.supplierMaster.rows[0].stockFiles).toBe("kaydian-stock; kaydian-daily");
  });
});

describe("a file added by hand", () => {
  it("is kept as a new list of the chosen supplier", async () => {
    const db = fakeDb();
    expect(await addUploadedFile(db, SHOP, { supplierId: "lime", filename: "my list.csv", content: csv("SKU,Qty\nA1,5\n") }, { name: "Sam" }, NOW)).toEqual({ ok: true });
    expect(db.stockMailFile.rows[0]).toMatchObject({ supplierId: "lime", status: "new", kind: "csv", mailbox: "upload", fromAddr: "uploaded by Sam", receivedAt: NOW });
    expect((await listInbox(db, SHOP)).files[0]).toMatchObject({ state: "ready", supplier: "Limelight" });
  });
  it("refuses an unknown supplier, a wrong type, an empty file and a huge one", async () => {
    const db = fakeDb();
    const base = { supplierId: "lime", filename: "a.csv", content: csv("x") };
    expect((await addUploadedFile(db, SHOP, { ...base, supplierId: "nope" }, null)).error).toBe("not_found");
    expect((await addUploadedFile(db, SHOP, { ...base, filename: "a.exe" }, null)).message).toMatch(/CSV, Excel/);
    expect((await addUploadedFile(db, SHOP, { ...base, content: Buffer.alloc(0) }, null)).message).toMatch(/empty/);
    expect((await addUploadedFile(db, SHOP, { ...base, content: Buffer.alloc(9 * 1024 * 1024) }, null)).message).toMatch(/larger/);
    expect(db.stockMailFile.rows).toHaveLength(0);
  });
});
