import { describe, expect, it, vi } from "vitest";
import { encrypt } from "../support/gmail.server.js";
import { readMailConfig, mailFrom } from "./config.server.js";
import { buildMime, gmailProvider, pickMailbox } from "./gmail-send.server.js";
import { createProvider } from "./providers.server.js";

const KEY = "a".repeat(64);
const ENV = { GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "sec", MAIL_TOKEN_KEY: KEY, SHOPIFY_APP_URL: "https://app.example.com", SHOPIFY_API_SECRET: "s" };
const boxes = [
  { id: "m1", address: "cs@x.com", name: "Customer Service", queue: "support" },
  { id: "m2", address: "delivery@x.com", name: "Delivery", queue: "support" },
  { id: "m3", address: "accounts@x.com", name: "Accounts", queue: "support" },
];
const decode = (raw) => Buffer.from(raw, "base64url").toString("utf8");

function world(over = {}) {
  const rows = over.boxes ?? boxes;
  const db = {
    store: { findFirst: async () => null },
    supportMailbox: { findMany: async () => rows.map((b) => ({ connection: "gmail", active: true, shop: "s", ...b })) },
    supportMailboxAuth: { findMany: async () => rows.map((b) => ({ mailboxId: b.id, refreshTokenEnc: encrypt(`rt-${b.id}`, KEY) })) },
  };
  const calls = [];
  const fetchImpl = vi.fn(async (url, init) => {
    calls.push({ url, init });
    if (String(url).includes("oauth2")) return new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 }), { status: 200 });
    if (String(url).includes("messages/send")) return over.sendResponse ?? new Response(JSON.stringify({ id: "g1" }), { status: 200 });
    return new Response("PDFDATA", { status: 200, headers: { "content-type": "application/pdf" } });
  });
  return { db, fetchImpl, calls };
}

describe("choosing the mailbox", () => {
  it("uses the reply-to address first, then the From address, then customer service", () => {
    expect(pickMailbox(boxes, { replyTo: "delivery@x.com", from: "A <cs@x.com>" }).id).toBe("m2");
    expect(pickMailbox(boxes, { replyTo: null, from: "A <accounts@x.com>" }).id).toBe("m3");
    expect(pickMailbox(boxes, { replyTo: "ud@elsewhere.com", from: "A" }).id).toBe("m1");
    expect(pickMailbox([], { replyTo: "x@y.com", from: "A" })).toBeNull();
  });
});

describe("the email itself", () => {
  it("is a multipart email with the sender name, reply-to and an attachment", () => {
    const mime = decode(buildMime({ from: "cs@x.com", fromName: "Urban Deco", to: "c@y.com", replyTo: "ud@x.com", subject: "Hi ü", html: "<p>Hello</p>", attachments: [{ filename: "inv.pdf", type: "application/pdf", data: Buffer.from("PDF") }] }));
    expect(mime).toContain("From: Urban Deco <cs@x.com>");
    expect(mime).toContain("Reply-To: ud@x.com");
    expect(mime).toContain("multipart/mixed");
    expect(mime).toContain('filename="inv.pdf"');
    expect(mime).toContain("=?UTF-8?B?");
  });
});

describe("gmailProvider.send", () => {
  const msg = { shop: "s", from: "Delivery Team <delivery@x.com>", replyTo: "delivery@x.com", to: ["c@y.com"], subject: "Your delivery", html: "<p>Hi</p>" };
  it("sends through the matching mailbox and returns Gmail's id", async () => {
    const w = world();
    const r = await gmailProvider({ db: w.db, env: ENV, fetchImpl: w.fetchImpl }).send(msg);
    expect(r).toEqual({ ok: true, id: "g1" });
    const send = w.calls.find((c) => String(c.url).includes("messages/send"));
    expect(send.init.headers.authorization).toBe("Bearer tok");
    expect(decode(JSON.parse(send.init.body).raw)).toContain("From: Delivery Team <delivery@x.com>");
  });
  it("fetches and attaches each file", async () => {
    const w = world();
    const r = await gmailProvider({ db: w.db, env: ENV, fetchImpl: w.fetchImpl }).send({ ...msg, attachments: [{ filename: "inv.pdf", url: "https://cdn.example.com/inv.pdf" }] });
    expect(r.ok).toBe(true);
    expect(decode(JSON.parse(w.calls.find((c) => String(c.url).includes("messages/send")).init.body).raw)).toContain('filename="inv.pdf"');
  });
  it("says so, without retrying, when no mailbox is connected", async () => {
    const w = world({ boxes: [] });
    expect(await gmailProvider({ db: w.db, env: ENV, fetchImpl: w.fetchImpl }).send(msg)).toMatchObject({ ok: false, retryable: false });
  });
  it("retries a Gmail 5xx or 429 and gives up on other refusals", async () => {
    const a = world({ sendResponse: new Response("{}", { status: 503 }) });
    expect(await gmailProvider({ db: a.db, env: ENV, fetchImpl: a.fetchImpl }).send(msg)).toMatchObject({ ok: false, retryable: true });
    const b = world({ sendResponse: new Response(JSON.stringify({ error: { message: "Invalid To header" } }), { status: 400 }) });
    expect(await gmailProvider({ db: b.db, env: ENV, fetchImpl: b.fetchImpl }).send(msg)).toMatchObject({ ok: false, retryable: false });
  });
  it("is off when Google sign-in is not set up", async () => {
    const w = world();
    expect(await gmailProvider({ db: w.db, env: {}, fetchImpl: w.fetchImpl }).send(msg)).toMatchObject({ ok: false, retryable: false });
  });
});

describe("mail config for the mailboxes", () => {
  it("accepts MAIL_PROVIDER=gmail once Google sign-in is set up, with the same test-mode rules", () => {
    expect(readMailConfig({ ...ENV, MAIL_PROVIDER: "gmail", MAIL_MODE: "test", MAIL_TEST_ALLOWLIST: "a@x.com", APP_ENV: "production" })).toMatchObject({ enabled: true, provider: "gmail" });
    expect(readMailConfig({ ...ENV, MAIL_PROVIDER: "gmail", MAIL_MODE: "test", APP_ENV: "production" })).toMatchObject({ enabled: false, reason: "no_allowlist" });
    expect(readMailConfig({ MAIL_PROVIDER: "gmail", MAIL_MODE: "live", APP_ENV: "production" })).toMatchObject({ enabled: false, reason: "gmail_not_set_up" });
    expect(readMailConfig({ ...ENV, MAIL_PROVIDER: "gmail", MAIL_MODE: "live", APP_ENV: "development" })).toMatchObject({ enabled: false, reason: "live_outside_production" });
  });
  it("uses the log provider in log mode and the mailboxes otherwise", () => {
    expect(createProvider({ mode: "log", provider: "gmail" }).name).toBe("log");
    expect(createProvider({ mode: "live", provider: "gmail" }, { db: {}, env: ENV }).name).toBe("gmail");
  });
  it("writes the From header with the site's own address for the mailboxes, and MAIL_FROM_ADDRESS for Resend", () => {
    expect(mailFrom({ provider: "gmail", fromAddress: null }, "Delivery Team", "delivery@x.com")).toBe("Delivery Team <delivery@x.com>");
    expect(mailFrom({ provider: "gmail", fromAddress: null }, "Alerts", null)).toBe("Alerts");
    expect(mailFrom({ provider: "resend", fromAddress: "no-reply@x.com" }, "Delivery Team", "delivery@x.com")).toBe("Delivery Team <no-reply@x.com>");
  });
});
