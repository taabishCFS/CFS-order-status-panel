import { beforeEach, describe, expect, it } from "vitest";
import { fakeSupportDb } from "./fake-db.js";
import { bodyOf, isBulkMail, toIngest } from "./gmail-parse.js";
import { completeConnect, decrypt, encrypt, makeState, pollMailbox, readState } from "./gmail.server.js";
import { ensureDefaults } from "./tickets.server.js";

const SHOP = "hub.myshopify.com";
const KEY = "0".repeat(63) + "1";
const cfg = { ok: true, clientId: "id", clientSecret: "sec", key: KEY, signKey: "shh", redirectUri: "https://x/api/gmail/callback" };
const b64 = (t) => Buffer.from(t).toString("base64url");
const msg = (o = {}) => ({ id: "m1", threadId: "th1", internalDate: String(Date.parse("2026-12-22T10:00:00Z")), labelIds: ["INBOX"], payload: { mimeType: "text/plain", headers: [{ name: "From", value: "Sam Lee <sam@x.com>" }, { name: "To", value: "customerservice@cfsonline.co.uk" }, { name: "Subject", value: "Where is order 1052" }], body: { data: b64("Hello there") } }, ...o });
const box = () => db.supportMailbox.rows.find((m) => m.address === "customerservice@cfsonline.co.uk");
let db;

beforeEach(async () => {
  db = fakeSupportDb({});
  await ensureDefaults(db, SHOP);
});

describe("reading Gmail messages", () => {
  it("reads plain text, and html with its tags removed", () => {
    expect(bodyOf(msg())).toBe("Hello there");
    const html = { payload: { mimeType: "multipart/alternative", parts: [{ mimeType: "text/html", body: { data: b64("<p>Hi <b>Sam</b></p><style>a{}</style>") } }] } };
    expect(bodyOf(html)).toBe("Hi Sam");
  });
  it("maps a customer mail, our own sent mail and skips drafts", () => {
    const b = { id: "box1", address: "customerservice@cfsonline.co.uk" };
    expect(toIngest(msg(), b)).toMatchObject({ mailboxId: "box1", threadKey: "th1", externalId: "m1", direction: "in", from: "sam@x.com", fromName: "Sam Lee", to: "customerservice@cfsonline.co.uk", subject: "Where is order 1052", attachOnly: false });
    const sent = msg({ labelIds: ["SENT"], payload: { ...msg().payload, headers: [{ name: "From", value: "customerservice@cfsonline.co.uk" }, { name: "To", value: "sam@x.com" }, { name: "Subject", value: "Re: x" }] } });
    expect(toIngest(sent, b)).toMatchObject({ direction: "out", to: "sam@x.com", attachOnly: true });
    expect(toIngest(msg({ labelIds: ["DRAFT"] }), b)).toEqual({ skip: "draft" });
  });
  it("spots bulk and automatic mail", () => {
    expect(isBulkMail(msg({ labelIds: ["CATEGORY_PROMOTIONS"] }))).toBe(true);
    expect(isBulkMail(msg({ payload: { headers: [{ name: "List-Unsubscribe", value: "<x>" }] } }))).toBe(true);
    expect(isBulkMail(msg({ payload: { headers: [{ name: "Auto-Submitted", value: "auto-replied" }] } }))).toBe(true);
    expect(isBulkMail(msg())).toBe(false);
  });
});

describe("secrets", () => {
  it("encrypts a token and reads it back, and a state is signed and expires", () => {
    const e = encrypt("refresh-token", KEY);
    expect(e).not.toContain("refresh-token");
    expect(decrypt(e, KEY)).toBe("refresh-token");
    const s = makeState({ mailboxId: "a" }, "shh", 1000);
    expect(readState(s, "shh", 2000)).toMatchObject({ mailboxId: "a" });
    expect(readState(s, "other", 2000)).toBeNull();
    expect(readState(s, "shh", 1000 + 11 * 60 * 1000)).toBeNull();
  });
});

describe("connecting and polling", () => {
  const google = (email, extra = {}) => async (url) => {
    const u = String(url);
    if (u.includes("oauth2.googleapis.com")) return Response.json({ access_token: "at", refresh_token: "rt" });
    if (u.includes("userinfo")) return Response.json({ email });
    return extra[u] ?? Response.json({});
  };
  it("stores the encrypted token only when the Google account is the mailbox, then reads only new mail", async () => {
    const now = new Date("2026-12-22T09:00:00Z");
    const state = makeState({ shop: SHOP, mailboxId: box().id, by: "Ann" }, cfg.signKey, now.getTime());
    expect(await completeConnect(db, cfg, { code: "c", state }, { fetchFn: google("someone@else.com"), now })).toMatchObject({ ok: false, error: "wrong_account" });
    expect(db.supportMailboxAuth.rows).toHaveLength(0);
    expect(await completeConnect(db, cfg, { code: "c", state: "bad" }, { fetchFn: google("x"), now })).toEqual({ ok: false, error: "bad_state" });
    expect(await completeConnect(db, cfg, { code: "c", state }, { fetchFn: google("CustomerService@cfsonline.co.uk"), now })).toMatchObject({ ok: true });
    expect(decrypt(db.supportMailboxAuth.rows[0].refreshTokenEnc, KEY)).toBe("rt");
    expect(box()).toMatchObject({ connection: "gmail", lastPolledAt: now });

    const fetchFn = async (url) => {
      const u = String(url);
      if (u.includes("oauth2.googleapis.com")) return Response.json({ access_token: "at" });
      if (u.includes("/messages?")) return Response.json({ messages: [{ id: "m2" }, { id: "m1" }] });
      if (u.includes("/messages/m1")) return Response.json(msg());
      if (u.includes("/messages/m2")) return Response.json(msg({ id: "m2", labelIds: ["SENT"], payload: { ...msg().payload, headers: [{ name: "From", value: "customerservice@cfsonline.co.uk" }, { name: "To", value: "sam@x.com" }, { name: "Subject", value: "Re: Where is order 1052" }], body: { data: b64("On its way") } } }));
      return Response.json({});
    };
    const done = await pollMailbox(db, cfg, box(), { fetchFn, now: new Date("2026-12-22T10:05:00Z") });
    expect(done).toMatchObject({ ok: true, read: 2, created: 1 });
    expect(db.supportTicket.rows).toHaveLength(1);
    expect(db.supportMessage.rows.map((m) => m.direction).sort()).toEqual(["in", "out"]);
    expect(db.supportTicket.rows[0].status).toBe("pending");
    // The same mail read again changes nothing.
    await pollMailbox(db, cfg, box(), { fetchFn, now: new Date("2026-12-22T10:10:00Z") });
    expect(db.supportMessage.rows).toHaveLength(2);
  });
  it("does not open a ticket for mail we sent first, and marks a bad sign-in", async () => {
    await db.supportMailboxAuth.create({ data: { mailboxId: box().id, shop: SHOP, refreshTokenEnc: encrypt("rt", KEY) } });
    await db.supportMailbox.update({ where: { id: box().id }, data: { connection: "gmail", lastPolledAt: new Date("2026-12-22T09:00:00Z") } });
    const sentOnly = async (url) => {
      const u = String(url);
      if (u.includes("oauth2.googleapis.com")) return Response.json({ access_token: "at" });
      if (u.includes("/messages?")) return Response.json({ messages: [{ id: "m2" }] });
      return Response.json(msg({ id: "m2", labelIds: ["SENT"], payload: { ...msg().payload, headers: [{ name: "From", value: "customerservice@cfsonline.co.uk" }, { name: "To", value: "buyer@x.com" }, { name: "Subject", value: "Hello" }] } }));
    };
    await pollMailbox(db, cfg, box(), { fetchFn: sentOnly });
    expect(db.supportTicket.rows).toHaveLength(0);
    const revoked = async () => Response.json({ error: "invalid_grant" }, { status: 400 });
    expect(await pollMailbox(db, cfg, box(), { fetchFn: revoked })).toMatchObject({ ok: false, error: "invalid_grant" });
    expect(box().connection).toBe("gmail_error");
  });
});
