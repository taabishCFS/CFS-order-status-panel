import { describe, expect, it, vi } from "vitest";
import { getOrderReview, readReview, setOrderReview } from "./order-review.server.js";

vi.mock("../email/seed/index.server", () => ({ ensureSeeded: async () => {} }));

const site = { name: "CFS", url: "https://x/", serviceEmail: "s@x", deliveriesEmail: "d@x", phone: "1", logoUrl: "l", fromName: "CFS", deliveriesFromName: "CFS D" };
function fakeDb({ email = "jane@example.com", review = null } = {}) {
  const queued = [];
  const state = { review };
  return {
    queued, state,
    order: { findUnique: async () => ({ name: "#1", customerName: "Jane Smith", email, site: "CFS" }) },
    orderLine: { findMany: async () => [] },
    emailSite: { findUnique: async () => site },
    emailTemplate: { findUnique: async ({ where }) => ({ layout: { body: "{{content}}" }, "review.request": { key: "review.request", subject: "Review {{order_number}}", body: "<p>Hi {{customer_first_name}}</p>", version: 1 } })[where.shop_key.key] ?? null },
    emailOutbox: { create: async ({ data }) => { queued.push(data); return { id: String(queued.length), ...data }; } },
    orderReview: {
      findUnique: async () => state.review,
      upsert: async ({ create, update }) => (state.review = { ...(state.review ?? create), ...update }),
    },
  };
}
const config = { enabled: true, fromAddress: "no-reply@x", internalCopyTo: "", trustpilotInviteTo: "tp+abc@invite.trustpilot.com" };
const actor = { id: "u", name: "Sam" };
const run = (db, eligible) => setOrderReview(db, { shop: "s", orderId: "gid://shopify/Order/1", eligible, actor, config });

describe("review eligible", () => {
  it("reads only a true or false", () => {
    expect(readReview({ eligible: true }).value).toEqual({ eligible: true });
    expect(readReview({ eligible: "Yes" }).error).toBe("bad_request");
  });
  it("starts as not eligible and not sent", async () => {
    expect(await getOrderReview(fakeDb(), "s", "o")).toMatchObject({ eligible: false, requestSent: false });
  });
  it("Yes queues one Trustpilot invitation to the Trustpilot address (not the customer) and records it", async () => {
    const db = fakeDb();
    const r = await run(db, true);
    expect(r).toMatchObject({ ok: true, review: { eligible: true, requestSent: true }, note: null });
    expect(db.queued).toHaveLength(1);
    expect(db.queued[0]).toMatchObject({ templateKey: "trustpilot.invitation", kind: "trustpilot", recipient: "tp+abc@invite.trustpilot.com", subject: "CFS Trustpilot Review Request : 1", dedupeKey: "trustpilot:gid://shopify/Order/1" });
    expect(db.queued[0].html).toContain("jane@example.com");
  });
  it("marks eligible without sending when the Trustpilot address is not set", async () => {
    const db = fakeDb();
    const r = await setOrderReview(db, { shop: "s", orderId: "gid://shopify/Order/1", eligible: true, actor, config: { ...config, trustpilotInviteTo: null } });
    expect(r.review).toMatchObject({ eligible: true, requestSent: false });
    expect(r.note).toMatch(/no Trustpilot invitation address/);
    expect(db.queued).toHaveLength(0);
  });
  it("sends to the brand's own Trustpilot address when it has one, and falls back to the server address otherwise", async () => {
    const db = fakeDb();
    db.emailSite.findUnique = async () => ({ ...site, trustpilotInviteEmail: " cfs-brand@invite.trustpilot.com " });
    await run(db, true);
    expect(db.queued[0].recipient).toBe("cfs-brand@invite.trustpilot.com");
    const none = fakeDb();
    none.emailSite.findUnique = async () => ({ ...site, trustpilotInviteEmail: "  " });
    await run(none, true);
    expect(none.queued[0].recipient).toBe("tp+abc@invite.trustpilot.com");
    const onlyBrand = fakeDb();
    onlyBrand.emailSite.findUnique = async () => ({ ...site, trustpilotInviteEmail: "own@invite.trustpilot.com" });
    await setOrderReview(onlyBrand, { shop: "s", orderId: "gid://shopify/Order/1", eligible: true, actor, config: { ...config, trustpilotInviteTo: null } });
    expect(onlyBrand.queued[0].recipient).toBe("own@invite.trustpilot.com");
  });
  it("never sends twice: No then Yes again sends nothing more", async () => {
    const db = fakeDb();
    await run(db, true);
    expect((await run(db, false)).review).toMatchObject({ eligible: false, requestSent: true });
    await run(db, true);
    expect(db.queued).toHaveLength(1);
  });
  it("marks eligible without sending when there is no customer address", async () => {
    const db = fakeDb({ email: "" });
    const r = await run(db, true);
    expect(r.review).toMatchObject({ eligible: true, requestSent: false });
    expect(r.note).toMatch(/no customer email/);
    expect(db.queued).toHaveLength(0);
  });
  it("saves nothing when email is off", async () => {
    const db = fakeDb();
    const r = await setOrderReview(db, { shop: "s", orderId: "gid://shopify/Order/1", eligible: true, actor, config: { ...config, enabled: false } });
    expect(r).toEqual({ ok: false, code: "email_off" });
    expect(db.state.review).toBeNull();
  });
});
