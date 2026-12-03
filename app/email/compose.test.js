import { describe, expect, it, vi } from "vitest";

vi.mock("./seed/index.server", () => ({ ensureSeeded: async () => {} }));
import { composeDraft, isComposerTemplate, readCompose, sendComposed } from "./compose.server.js";
import { sanitizeEmailHtml, textOf } from "./sanitize.js";

const site = { name: "CFS", url: "https://x/", serviceEmail: "s@x", deliveriesEmail: "d@x", phone: "1", logoUrl: "l", fromName: "CFS Service", deliveriesFromName: "CFS Deliveries" };
const order = { name: "#1038", customerName: "Jane Smith", email: "jane@example.com", site: "CFS" };
function fakeDb(over = {}) {
  const queued = [];
  return {
    queued,
    emailTemplate: { findUnique: async ({ where }) => ({ layout: { body: "<div>{{content}}</div>" }, hello: { key: "hello", subject: "Hi {{customer_first_name}}", body: "<p>Dear {{customer_name}}</p>", version: 2 } })[where.shop_key.key] ?? null, findMany: async () => [], count: async () => 1, create: async () => ({}) },
    emailSite: { findUnique: async () => site, findMany: async () => [{}], count: async () => 1, create: async () => ({}) },
    order: { findUnique: async () => ({ ...order, ...over }) },
    orderLine: { findMany: async () => [] },
    emailOutbox: { create: async ({ data }) => { queued.push(data); return { id: String(queued.length), ...data }; } },
  };
}
const config = { enabled: true, fromAddress: "no-reply@x", internalCopyTo: "copy@x" };
const actor = { id: "u", name: "Sam" };

describe("sanitizeEmailHtml", () => {
  it("keeps simple formatting and safe links", () => {
    expect(sanitizeEmailHtml('<p>Hi <b>there</b> <a href="https://a.com/?x=1&y=2">go</a></p>')).toBe('<p>Hi <b>there</b> <a href="https://a.com/?x=1&amp;y=2">go</a></p>');
  });
  it("removes scripts, handlers, bad links and unknown tags", () => {
    const out = sanitizeEmailHtml('<script>alert(1)</script><p onclick="x()" style="color:#ff0000;position:fixed">a</p><a href="javascript:alert(1)">b</a><img src=x onerror=y><iframe src="z"></iframe>');
    expect(out).toBe('<p style="color: #ff0000">a</p><a>b</a>');
  });
  it("escapes stray angle brackets and closes open tags", () => {
    expect(sanitizeEmailHtml("1 < 2 <b>bold")).toBe("1 &lt; 2 <b>bold</b>");
  });
  it("reads text for the empty check", () => {
    expect(textOf("<p>&nbsp;<br></p>")).toBe("");
    expect(textOf("<p>Hi</p>")).toBe("Hi");
  });
});

describe("readCompose", () => {
  it("needs a subject, a message and a key", () => {
    expect(readCompose({ subject: "", html: "<p>a</p>", idempotencyKey: "k" }).error).toBe("no_subject");
    expect(readCompose({ subject: "S", html: "<p><br></p>", idempotencyKey: "k" }).error).toBe("no_message");
    expect(readCompose({ subject: "S", html: "<p>a</p>" }).error).toBe("bad_request");
    expect(readCompose({ subject: "S", html: "<p>a<script>x</script></p>", idempotencyKey: "k" }).value.html).toBe("<p>a</p>");
  });
});

describe("composeDraft", () => {
  it("fills a template for the order", async () => {
    expect(await composeDraft(fakeDb(), "s", "o", "hello", actor)).toMatchObject({ ok: true, to: "jane@example.com", subject: "Hi Jane", html: "<p>Dear Jane Smith</p>" });
  });
  it("starts from a greeting without a template, and refuses layout and supplier templates", async () => {
    const r = await composeDraft(fakeDb(), "s", "o", null, actor);
    expect(r.html).toContain("Dear Jane,");
    expect((await composeDraft(fakeDb(), "s", "o", "layout", actor)).code).toBe("unknown_template");
    expect(isComposerTemplate("supplier.chaseup")).toBe(false);
  });
});

describe("sendComposed", () => {
  it("queues the customer email inside the layout, and an internal copy", async () => {
    const db = fakeDb();
    const r = await sendComposed(db, { shop: "s", orderId: "o", subject: "Hello", html: "<p>Hi {{customer_name}}</p>", idempotencyKey: "k", actor, config });
    expect(r.ok).toBe(true);
    expect(db.queued).toHaveLength(2);
    expect(db.queued[0]).toMatchObject({ kind: "customer", recipient: "jane@example.com", status: "queued", templateKey: "manual", html: "<div><p>Hi {{customer_name}}</p></div>" });
    expect(db.queued[1]).toMatchObject({ kind: "internal_copy", subject: "Hello : Sam" });
  });
  it("skips a customer with no address and refuses when email is off", async () => {
    const db = fakeDb({ email: "" });
    await sendComposed(db, { shop: "s", orderId: "o", subject: "S", html: "<p>a</p>", idempotencyKey: "k", actor, config: { ...config, internalCopyTo: "" } });
    expect(db.queued[0]).toMatchObject({ status: "skipped", error: "no_recipient" });
    expect((await sendComposed(fakeDb(), { shop: "s", orderId: "o", subject: "S", html: "a", idempotencyKey: "k", actor, config: { ...config, enabled: false } })).code).toBe("email_off");
  });
});
