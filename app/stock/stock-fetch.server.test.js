import { describe, expect, it } from "vitest";
import { encrypt } from "../support/gmail.server.js";
import { acceptConverted, acceptFetched, convertJobs, fetchSettings, requestFetch, saveFetchSwitch, workerJobs } from "./stock-fetch.server.js";

const SHOP = "hub.myshopify.com";
const KEY = "b".repeat(64);
const ENV = { MAIL_TOKEN_KEY: KEY };
const NOW = new Date("2027-01-10T12:00:00Z");

function table(rows) {
  const ok = (r, where = {}) => Object.entries(where).every(([k, v]) => (v && typeof v === "object" && !(v instanceof Date) ? ("not" in v ? r[k] !== v.not : true) : r[k] === v));
  return {
    rows,
    findFirst: async ({ where } = {}) => rows.find((r) => ok(r, where)) ?? null,
    findMany: async ({ where, orderBy } = {}) => {
      const hit = rows.filter((r) => ok(r, where));
      if (orderBy?.receivedAt === "desc") hit.sort((a, b) => b.receivedAt - a.receivedAt);
      return hit;
    },
    create: async ({ data }) => { const r = { id: `n${rows.length + 1}`, ...data }; rows.push(r); return r; },
    update: async ({ where, data }) => Object.assign(rows.find((r) => ok(r, where)), data),
    upsert: async ({ where, create, update }) => { const r = rows.find((x) => ok(x, where)); return r ? Object.assign(r, update) : (rows.push({ id: "x", ...create }), create); },
  };
}
const sup = (o) => ({ id: "k", shop: SHOP, active: true, name: "Kaydian", legacyBrandId: 5, stockSource: "online", stockFrequency: "daily", website: "https://k.test", loginUser: encrypt("me@k.test", KEY), loginPassword: encrypt("s3cret", KEY), stockSpecial: false, stockFetchedAt: null, stockFetchTriedAt: null, stockFetchNote: null, stockFetchNow: false, ...o });
const fdb = (suppliers, files = [], set = {}) => ({
  shopSetting: table([{ shop: SHOP, stockFetchOn: true, stockMailOn: true, ...set }]),
  supplierMaster: table(suppliers),
  stockMailFile: table(files),
});
const file = (o) => ({ id: "f1", shop: SHOP, supplierId: "k", mailbox: "Stock", status: "new", kind: "csv", filename: "a.csv", fromAddr: "x@y.z", subject: "s", receivedAt: new Date("2027-01-09T00:00:00Z"), content: Buffer.from("A,B\n1,2\n"), ...o });

describe("supplier website fetch", () => {
  it("hands the worker the due suppliers with the login decrypted, and nothing while the switch is off", async () => {
    const out = await workerJobs(fdb([sup()]), SHOP, ENV, NOW);
    expect(out).toEqual({ on: true, jobs: [{ supplierId: "k", brandId: 5, name: "Kaydian", website: "https://k.test", credentials: { username: "me@k.test", password: "s3cret", api_key: "s3cret", account: "me@k.test", ftp_host: "", ftp_username: "me@k.test", ftp_password: "s3cret" } }] });
    expect(await workerJobs(fdb([sup()], [], { stockFetchOn: false }), SHOP, ENV, NOW)).toEqual({ on: false, jobs: [] });
  });
  it("keeps a fetched file as a new list and records the time", async () => {
    const db = fdb([sup({ stockFetchNow: true })]);
    expect(await acceptFetched(db, SHOP, { supplierId: "k", filename: "stock.csv", content: Buffer.from("SKU,Qty\nA,1\n") }, NOW)).toEqual({ ok: true, stored: true });
    expect(db.stockMailFile.rows[0]).toMatchObject({ supplierId: "k", mailbox: "website", status: "new", kind: "csv", receivedAt: NOW });
    expect(db.supplierMaster.rows[0]).toMatchObject({ stockFetchedAt: NOW, stockFetchNow: false, stockFetchNote: "Fetched." });
    expect((await workerJobs(db, SHOP, ENV, new Date(NOW.getTime() + 3600000))).jobs).toEqual([]); // not due again yet
  });
  it("records a failure with its reason and keeps the request off until the retry wait", async () => {
    const db = fdb([sup()]);
    await acceptFetched(db, SHOP, { supplierId: "k", error: "Login failed:\n wrong   password" }, NOW);
    expect(db.supplierMaster.rows[0]).toMatchObject({ stockFetchTriedAt: NOW, stockFetchNote: "Login failed: wrong password", stockFetchedAt: null });
    expect(db.stockMailFile.rows).toHaveLength(0);
    expect((await workerJobs(db, SHOP, ENV, new Date(NOW.getTime() + 3600000))).jobs).toEqual([]);
    expect((await workerJobs(db, SHOP, ENV, new Date(NOW.getTime() + 4 * 3600000))).jobs).toHaveLength(1);
  });
  it("refuses an unknown supplier, a wrong file type and a huge file", async () => {
    const db = fdb([sup()]);
    expect((await acceptFetched(db, SHOP, { supplierId: "nope", filename: "a.csv", content: Buffer.from("x") }, NOW)).error).toBe("not_found");
    expect((await acceptFetched(db, SHOP, { supplierId: "k", filename: "a.exe", content: Buffer.from("x") }, NOW)).error).toBe("bad_request");
    expect((await acceptFetched(db, SHOP, { supplierId: "k", filename: "a.csv", content: Buffer.alloc(9 * 1024 * 1024) }, NOW)).error).toBe("bad_request");
  });
  it("lets a person ask for a fetch, only for online suppliers", async () => {
    const db = fdb([sup({ stockFetchTriedAt: NOW }), sup({ id: "m", stockSource: "email" })]);
    expect(await requestFetch(db, SHOP, "k")).toEqual({ ok: true });
    expect(db.supplierMaster.rows[0]).toMatchObject({ stockFetchNow: true, stockFetchTriedAt: null });
    expect((await requestFetch(db, SHOP, "m")).error).toBe("bad_request");
    expect((await requestFetch(db, SHOP, "zzz")).error).toBe("not_found");
  });
  it("shows the page its suppliers and the switch", async () => {
    const db = fdb([sup({ stockFetchedAt: NOW })]);
    expect(await saveFetchSwitch(db, SHOP, false, { name: "Sam" })).toEqual({ ok: true });
    expect(await fetchSettings(db, SHOP)).toMatchObject({ on: false, suppliers: [{ id: "k", name: "Kaydian", hasLogin: true, fetchedAt: NOW.toISOString(), now: false }] });
  });
});

describe("converter jobs", () => {
  it("offers PDFs, .xls and own-layout suppliers once each, with their bytes, and only while stock mail is on", async () => {
    const files = [file({ id: "p", kind: "pdf", filename: "a.pdf" }), file({ id: "s", supplierId: "sp", filename: "b.xlsx", kind: "xlsx" }), file({ id: "ok", kind: "csv" }), file({ id: "done", kind: "pdf", status: "ignored" }), file({ id: "c", kind: "csv", mailbox: "converted", supplierId: "sp" })];
    const db = fdb([sup(), sup({ id: "sp", stockSpecial: true, name: "Special" })], files);
    const out = await convertJobs(db, SHOP);
    expect(out.jobs.map((j) => j.fileId).sort()).toEqual(["p", "s"]);
    expect(out.jobs[0]).toMatchObject({ base64: Buffer.from("A,B\n1,2\n").toString("base64") });
    expect(await convertJobs(fdb([sup()], files, { stockMailOn: false }), SHOP)).toEqual({ jobs: [] });
  });
  it("groups the files of one mail for a supplier with its own layout, and uses them all up when converted", async () => {
    const files = [file({ id: "a", supplierId: "sp", kind: "pdf", filename: "a.pdf", messageId: "m1" }), file({ id: "b", supplierId: "sp", kind: "pdf", filename: "b.pdf", messageId: "m1" }), file({ id: "c", supplierId: "sp", kind: "pdf", filename: "c.pdf", messageId: "m2" })];
    const db = fdb([sup({ id: "sp", stockSpecial: true, name: "Homebrands" })], files);
    const out = await convertJobs(db, SHOP);
    expect(out.jobs.map((j) => j.group.map((g) => g.fileId))).toEqual([["a", "b"], ["c"]]);
    expect(out.jobs[0]).toMatchObject({ fileId: "a", filename: "a.pdf" });
    await acceptConverted(db, SHOP, { fileId: "a", fileIds: ["a", "b", "other-mail-c"], filename: "h.csv", content: Buffer.from("Product code,on hand\nA,1\n") }, NOW);
    expect(db.stockMailFile.rows.filter((r) => r.mailbox !== "converted").map((r) => [r.id, r.status])).toEqual([["a", "ignored"], ["b", "ignored"], ["c", "new"]]);
  });
  it("replaces the original with the converted CSV, same supplier and arrival time", async () => {
    const orig = file({ id: "p", kind: "pdf", filename: "Lead times.pdf" });
    const db = fdb([sup()], [orig]);
    expect(await acceptConverted(db, SHOP, { fileId: "p", filename: "lead-times.csv", content: Buffer.from("Product code,on hand\nA,1\n") }, NOW)).toEqual({ ok: true, stored: true });
    expect(db.stockMailFile.rows[0]).toMatchObject({ status: "ignored", note: "Converted to lead-times.csv." });
    expect(db.stockMailFile.rows[1]).toMatchObject({ supplierId: "k", mailbox: "converted", status: "new", kind: "csv", receivedAt: orig.receivedAt, note: "Converted from Lead times.pdf." });
  });
  it("notes a failed conversion on the file and refuses a non-CSV result", async () => {
    const db = fdb([sup()], [file({ id: "p", kind: "pdf" })]);
    await acceptConverted(db, SHOP, { fileId: "p", error: "no table found" }, NOW);
    expect(db.stockMailFile.rows[0]).toMatchObject({ status: "new", note: "Not converted: no table found" });
    expect((await acceptConverted(db, SHOP, { fileId: "p", filename: "x.pdf", content: Buffer.from("x") }, NOW)).error).toBe("bad_request");
    expect((await acceptConverted(db, SHOP, { fileId: "zz", filename: "x.csv", content: Buffer.from("x") }, NOW)).error).toBe("not_found");
  });
});
