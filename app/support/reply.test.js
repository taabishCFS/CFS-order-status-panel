import { beforeEach, describe, expect, it } from "vitest";
import { fakeSupportDb } from "./fake-db.js";
import { readSignature } from "./signature.server.js";
import { encrypt } from "./gmail.server.js";
import { buildRaw, sendReply, signature } from "./reply.server.js";

const SHOP = "hub.myshopify.com";
const KEY = "ab".repeat(32);
const cfg = { key: KEY, clientId: "c", clientSecret: "s" };
const live = { enabled: true, mode: "live", allowlist: [] };
let db, sentBodies, fetchFn;

beforeEach(() => {
  db = fakeSupportDb();
  db.emailSite = { findFirst: async () => ({ name: "Choice Furniture Superstore", url: "https://www.choicefurnituresuperstore.co.uk/", phone: "0116-296-3800", logoUrl: "https://x/logo.png" }) };
  db.supportMailbox.rows.push({ id: "m1", shop: SHOP, address: "customerservice@cfsonline.co.uk", name: "Customer service", connection: "gmail" });
  db.supportMailboxAuth.rows.push({ mailboxId: "m1", shop: SHOP, refreshTokenEnc: encrypt("rt", KEY) });
  db.supportTicket.rows.push({ id: "T1", shop: SHOP, number: 7, mailboxId: "m1", threadKey: "18c3f2a4b5d6e7f8", subject: "Where is my order", customerEmail: "sam@x.com", status: "open", ownerId: null });
  sentBodies = [];
  fetchFn = async (url, init) => {
    if (String(url).includes("oauth2")) return Response.json({ access_token: "at" });
    sentBodies.push(JSON.parse(init.body));
    return Response.json({ id: "sent1" });
  };
});
const send = (o = {}, mail = live) => sendReply(db, cfg, mail, { shop: SHOP, ticketId: "T1", text: "Hello Sam, it is on its way.", actor: { id: "s1", name: "Harris Khan" }, fetchFn, ...o });

describe("replying from a ticket", () => {
  it("signs with the first name and the team block", () => {
    const s = signature({ staffName: "Harris Khan", site: null, mailbox: { address: "customerservice@cfsonline.co.uk", name: "Customer service", teamName: "Customer Service Team" } });
    expect(s.text).toContain("Kind regards,\nHarris");
    expect(s.text).toContain("Customer Service Team");
    expect(s.html).toContain("Grosvenor Works, Grosvenor Street, Leicester, LE1 3LR");
    expect(s.text).toContain("E: customerservice@cfsonline.co.uk");
    expect(s.text).toContain("P: 01162963800");
  });
  it("names the team and the email after the mailbox", () => {
    const d = signature({ staffName: "Harris Khan", site: null, mailbox: { address: "deliveries@cfsonline.co.uk", name: "Deliveries", teamName: "Delivery Team" } });
    expect(d.text).toContain("--\nDelivery Team\nChoice Furniture Superstore");
    expect(d.text).toContain("E: deliveries@cfsonline.co.uk");
    expect(signature({ staffName: "H", site: null, mailbox: { address: "x@y.com", name: "Accounts", teamName: "" } }).text).toContain("--\nAccounts\n");
  });
  it("uses the saved details and pictures, not fixed text", () => {
    const details = readSignature({ company: "Acme Ltd", phone: "0123 456", web: "www.acme.test", address: "1 High St", hours: "9 to 5", disclaimer: "Private.", social: [{ src: "https://cdn.test/fb.png", href: "https://fb.test/acme", alt: "Facebook", width: 24, height: 24 }], badges: [] });
    const s = signature({ staffName: "Harris Khan", site: null, mailbox: { address: "a@acme.test", name: "A", teamName: "Acme Team" }, details });
    expect(s.text).toContain("Acme Team\nAcme Ltd");
    expect(s.text).toContain("P: 0123 456");
    expect(s.html).toContain('src="https://cdn.test/fb.png"');
    expect(s.text).not.toContain("Choice Furniture");
  });
  it("builds a multipart email with the reply and the signature", () => {
    const raw = Buffer.from(buildRaw({ from: "a@b.com", fromName: "CS", to: "c@d.com", subject: "Re: Hi", text: "plain", html: "<b>h</b>" }), "base64url").toString();
    expect(raw).toContain("To: c@d.com");
    expect(raw).toContain("multipart/alternative");
  });
  it("sends in the Gmail thread, keeps the message, makes the ticket Pending and takes it", async () => {
    expect(await send()).toEqual({ ok: true, messageId: "sent1" });
    expect(sentBodies[0].threadId).toBe("18c3f2a4b5d6e7f8");
    expect(Buffer.from(sentBodies[0].raw, "base64url").toString()).toContain("Subject: Re: Where is my order");
    expect(db.supportMessage.rows[0]).toMatchObject({ direction: "out", externalId: "sent1", toAddr: "sam@x.com", authorName: "Harris Khan" });
    expect(db.supportTicket.rows[0]).toMatchObject({ status: "pending", ownerId: "s1" });
  });
  it("refuses when email is off, in test mode for other addresses, without a connection, or with no text", async () => {
    expect(await send({}, { enabled: false, mode: "log", allowlist: [] })).toMatchObject({ error: "email_off" });
    expect(await send({}, { enabled: true, mode: "test", allowlist: ["me@x.com"] })).toMatchObject({ error: "test_mode" });
    expect((await send({}, { enabled: true, mode: "test", allowlist: ["sam@x.com"] })).ok).toBe(true);
    db.supportMailbox.rows[0].connection = "none";
    expect(await send()).toEqual({ ok: false, error: "not_connected" });
    expect(await send({ text: " " })).toEqual({ ok: false, error: "bad_request" });
    expect(await send({ ticketId: "nope" })).toEqual({ ok: false, error: "no_ticket" });
  });
});
