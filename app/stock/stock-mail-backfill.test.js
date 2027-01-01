import { describe, expect, it } from "vitest";
import { encrypt } from "../support/crypto.server.js";
import { backfillStockMail } from "../support/gmail.server.js";

const SHOP = "hub.myshopify.com";
const KEY = "b".repeat(64);
const CFG = { ok: true, clientId: "id", clientSecret: "secret", key: KEY };
const NOW = new Date("2027-01-10T10:00:00Z");

function table(rows = []) {
  let n = 0;
  const ok = (row, where = {}) => Object.entries(where).every(([k, v]) => row[k] === v);
  return {
    rows,
    findFirst: async ({ where } = {}) => rows.find((x) => ok(x, where)) ?? null,
    findMany: async ({ where } = {}) => rows.filter((x) => ok(x, where)),
    create: async ({ data }) => { const r = { id: `f${++n}`, ...data }; rows.push(r); return r; },
  };
}
function fakeDb({ on = true } = {}) {
  return {
    shopSetting: table([{ shop: SHOP, stockMailOn: on }]),
    supplierMaster: table([
      { id: "lime", shop: SHOP, active: true, name: "Limelight", supplierEmail: "stock@limelight.co.uk", stockSenders: null },
      { id: "jb", shop: SHOP, active: true, name: "Julian Bowen", stockSenders: "@julianbowen.com; orders@jb.com", supplierEmail: null },
      { id: "none", shop: SHOP, active: true, name: "No sender" },
    ]),
    supportMailbox: table([{ id: "box1", shop: SHOP, address: "support@cfs.co.uk", connection: "gmail", active: true }, { id: "box2", shop: SHOP, address: "old@cfs.co.uk", connection: "none", active: true }]),
    supportMailboxAuth: table([{ mailboxId: "box1", refreshTokenEnc: encrypt("refresh", KEY) }]),
    stockMailFile: table(),
  };
}
const msg = (id, from, filename, labels = []) => ({
  id, labelIds: labels, internalDate: String(new Date("2027-01-03T09:00:00Z").getTime()),
  payload: { headers: [{ name: "From", value: from }, { name: "Subject", value: "Stock" }], parts: [{ filename, body: { attachmentId: `att-${id}` } }] },
});
function gmail(messages, seen = []) {
  return async (url) => {
    seen.push(String(url));
    const u = String(url);
    const reply = (body) => ({ ok: true, status: 200, json: async () => body });
    if (u.includes("oauth2.googleapis.com/token")) return reply({ access_token: "tok" });
    if (u.includes("/attachments/")) return reply({ data: Buffer.from("SKU,Qty\nA1,5\n").toString("base64url") });
    const one = /messages\/([^?/]+)\?format=full/.exec(u);
    if (one) return reply(messages.find((m) => m.id === one[1]));
    if (u.includes("/messages?")) return reply({ messages: messages.map((m) => ({ id: m.id })) });
    throw new Error(`unexpected ${u}`);
  };
}

describe("fetching earlier stock mail", () => {
  it("refuses while stock mail is off, and when no supplier has a sender", async () => {
    expect((await backfillStockMail(fakeDb({ on: false }), CFG, SHOP, { fetchFn: gmail([]) })).error).toBe("switched_off");
  });
  it("also searches by the stock words, and keeps a mail only guessed from a supplier's name as a guess", async () => {
    const db = fakeDb();
    db.supplierMaster.rows.splice(0, 3, { id: "lime", shop: SHOP, active: true, name: "Limelight Beds", vendor: "Limelight", supplierEmail: null });
    const seen = [];
    const guess = msg("g1", "Jo <jo@some-other-domain.com>", "Limelight stock 5 Jan.csv");
    guess.payload.headers[1].value = "Limelight inventory";
    const unrelated = msg("g2", "a@b.com", "stock.csv");
    unrelated.payload.headers[1].value = "Our stock";
    const out = await backfillStockMail(db, CFG, SHOP, { fetchFn: gmail([guess, unrelated], seen), now: NOW });
    expect(out.mailboxes[0]).toMatchObject({ found: 2, stored: 1 });
    expect(db.stockMailFile.rows[0]).toMatchObject({ filename: "Limelight stock 5 Jan.csv", supplierId: "lime", status: "guess" });
    const search = decodeURIComponent(seen.find((u) => u.includes("/messages?")).replace(/\+/g, " "));
    expect(search).toContain("subject:stock OR filename:stock OR subject:inventory");
    expect(search).not.toContain("from:(");
  });
  it("searches the connected mailboxes for the suppliers' senders and keeps their lists once", async () => {
    const db = fakeDb();
    const seen = [];
    const messages = [msg("m1", "Stock <stock@limelight.co.uk>", "limelight.csv"), msg("m2", "x@julianbowen.com", "jb.csv"), msg("m3", "stranger@x.com", "junk.csv"), msg("m4", "stock@limelight.co.uk", "sent.csv", ["SENT"])];
    const progress = [];
    const out = await backfillStockMail(db, CFG, SHOP, { days: 14, fetchFn: gmail(messages, seen), now: NOW, onProgress: (p) => progress.push(p) });
    expect(progress.at(-1)).toEqual({ processed: 4, total: 4 });
    expect(out.mailboxes).toEqual([{ address: "support@cfs.co.uk", found: 4, stored: 2, duplicate: 0, noFile: 0, noMatch: 1, more: false }]);
    expect(db.stockMailFile.rows.map((f) => [f.filename, f.supplierId, f.mailbox])).toEqual([["limelight.csv", "lime", "support@cfs.co.uk"], ["jb.csv", "jb", "support@cfs.co.uk"]]);
    const search = decodeURIComponent(seen.find((u) => u.includes("/messages?")).replace(/\+/g, " "));
    expect(search).toContain("from:(stock@limelight.co.uk OR julianbowen.com OR orders@jb.com)");
    expect(search).toContain("has:attachment");
    expect(search).toContain(`after:${Math.floor(new Date("2026-12-27T10:00:00Z").getTime() / 1000)}`);
    const fullReads = [];
    const counting = gmail(messages, fullReads);
    const again = await backfillStockMail(db, CFG, SHOP, { days: 14, fetchFn: counting, now: NOW });
    // mail already kept is not read again (only the two not kept: the stranger's and the sent one)
    expect(fullReads.filter((u) => u.includes("format=full")).map((u) => /messages\/(\w+)\?/.exec(u)[1]).sort()).toEqual(["m3", "m4"]);
    expect(again.mailboxes[0]).toMatchObject({ found: 4, stored: 0, duplicate: 2 });
    expect(db.stockMailFile.rows).toHaveLength(2);
  });
  it("reports a mailbox that cannot be read and carries on", async () => {
    const db = fakeDb();
    db.supportMailboxAuth.rows.length = 0;
    expect((await backfillStockMail(db, CFG, SHOP, { fetchFn: gmail([]) })).mailboxes).toEqual([{ address: "support@cfs.co.uk", error: "Not connected" }]);
  });
});
