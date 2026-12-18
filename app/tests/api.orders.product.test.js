import { beforeEach, describe, expect, it, vi } from "vitest";

let admin;
let svc;
vi.mock("../shopify.server", () => ({ authenticate: { admin: (...a) => admin(...a) } }));
vi.mock("../orders/product-change.server", () => ({ searchVariants: (...a) => svc.search(...a), changeProduct: (...a) => svc.change(...a), variantProduct: (...a) => svc.variantProduct(...a) }));
vi.mock("../orders/lead-time.server", () => ({ setLeadTimeDates: (...a) => svc.lead(...a) }));
vi.mock("../orders/add-configured.server", () => ({ quoteNewLine: (...a) => svc.quote(...a), recordOptions: (...a) => svc.record(...a), optionsText: (opts) => opts.map((o) => `${o.group}: ${o.label}`).join(", ") }));
vi.mock("../configurator/client.server", () => ({ callConfigurator: async () => ({}), ConfiguratorError: class extends Error {} }));

vi.mock("../db.server", () => ({ default: {} })); // nothing here should reach the real database
vi.mock("../staff/permissions.server", () => ({ refusal: async () => null }));

const route = await import("../routes/api.orders.$id.product.jsx");

const session = (over = {}) => ({ shop: "s.myshopify.com", isOnline: true, onlineAccessInfo: { associated_user: { id: 9, first_name: "Sam", last_name: "Patel" } }, ...over });
const post = (body) => new Request("https://app.test/api/orders/5/product", { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
const V = "gid://shopify/ProductVariant/9";

beforeEach(() => {
  admin = async () => ({ session: session(), admin: { graphql: "gql" }, cors: (r) => r });
  svc = { lead: vi.fn(async () => 1), search: vi.fn(async () => [{ id: V }]), change: vi.fn(async () => ({ from: null, to: "Bergen x 1 = £50.00" })) };
});

describe("GET /api/orders/:id/product", () => {
  it("searches products by the q text", async () => {
    const res = await route.loader({ request: new Request("https://app.test/x?q=oslo"), params: { id: "5" } });
    expect(await res.json()).toEqual({ products: [{ id: V }] });
    expect(svc.search).toHaveBeenCalledWith("gql", "oslo");
  });
  it("says so when Shopify cannot be read", async () => {
    svc.search = vi.fn(async () => { throw new Error("down"); });
    expect((await route.loader({ request: new Request("https://app.test/x?q=a"), params: { id: "5" } })).status).toBe(502);
  });
});

describe("POST /api/orders/:id/product", () => {
  it("adds the product and returns the history text, naming the staff member in the order note", async () => {
    const res = await route.action({ request: post({ variantId: V, quantity: 1 }), params: { id: "5" } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, from: null, to: "Bergen x 1 = £50.00" });
    const arg = svc.change.mock.calls[0][1];
    expect(arg).toMatchObject({ orderId: "gid://shopify/Order/5", variantId: V, quantity: 1, replaceLineItemId: null });
    expect(arg.note).toBe("Product added by Sam Patel");
  });
  it("sets the new line's expected date from its product's delivery time, counted from today, and still succeeds if that fails", async () => {
    svc.change = vi.fn(async () => ({ from: null, to: "Bergen x 1 = £50.00", lineId: "gid://shopify/LineItem/77" }));
    const res = await route.action({ request: post({ variantId: V, quantity: 1 }), params: { id: "5" } });
    expect(res.status).toBe(200);
    expect(svc.lead.mock.calls[0][1]).toMatchObject({ orderId: "gid://shopify/Order/5", onlyLineIds: ["gid://shopify/LineItem/77"] });
    expect(Date.now() - Date.parse(svc.lead.mock.calls[0][1].from)).toBeLessThan(5000);
    svc.lead = vi.fn(async () => { throw new Error("down"); });
    expect((await route.action({ request: post({ variantId: V, quantity: 1 }), params: { id: "5" } })).status).toBe(200);
  });
  it("words the note as a replacement when a line is swapped", async () => {
    await route.action({ request: post({ variantId: V, quantity: 1, replaceLineItemId: "gid://shopify/LineItem/3" }), params: { id: "5" } });
    expect(svc.change.mock.calls[0][1].note).toBe("Product replaced by Sam Patel");
  });
  it("refuses an unverified staff member, a bad id, bad JSON and bad input", async () => {
    admin = async () => ({ session: session({ isOnline: false }), admin: { graphql: "gql" }, cors: (r) => r });
    expect((await route.action({ request: post({ variantId: V, quantity: 1 }), params: { id: "5" } })).status).toBe(403);
    admin = async () => ({ session: session(), admin: { graphql: "gql" }, cors: (r) => r });
    expect((await route.action({ request: post({ variantId: V, quantity: 1 }), params: { id: "x" } })).status).toBe(400);
    expect((await route.action({ request: post("{"), params: { id: "5" } })).status).toBe(400);
    const bad = await route.action({ request: post({ variantId: V, quantity: 0 }), params: { id: "5" } });
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toBe("bad_quantity");
    expect(svc.change).not.toHaveBeenCalled();
  });
  it("returns Shopify's reason when the edit is refused, and rejects other methods", async () => {
    svc.change = vi.fn(async () => { throw Object.assign(new Error("Variant not found"), { stage: "add" }); });
    const res = await route.action({ request: post({ variantId: V, quantity: 1 }), params: { id: "5" } });
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "shopify_rejected", message: "Variant not found" });
    expect((await route.action({ request: new Request("https://app.test/x", { method: "PUT" }), params: { id: "5" } })).status).toBe(405);
  });
});

describe("POST /api/orders/:id/product for a configurator product", () => {
  const configured = { choiceIds: ["C1"], quantities: {} };
  it("prices the choices with the configurator first, adds the product, then posts the options' price", async () => {
    svc.variantProduct = vi.fn(async () => ({ productId: "11539", sku: "UD-11539-1", priceMinor: 27719 }));
    svc.change = vi.fn(async () => ({ from: null, to: "Celle x 2 = £554.38", lineId: "gid://shopify/LineItem/77", percent: 30, title: "Celle Wardrobe", variantTitle: "3100" }));
    const calls = { quote: [], record: [] };
    svc.quote = vi.fn(async (a) => { calls.quote.push(a); return { ok: true, quote: { baseCents: 27719, totalCents: 30219, lines: [{ choiceId: "C1", group: "Colour", label: "Alpine White", quantity: 1, cents: 2500 }] } }; });
    svc.record = vi.fn(async (a) => { calls.record.push(a); return { ok: true, deltaMinor: 5000 }; });
    const res = await route.action({ request: post({ variantId: V, quantity: 2, configured }), params: { id: "5" } });
    expect(await res.json()).toEqual({ ok: true, from: null, to: "Celle x 2 = £554.38; options: Colour: Alpine White", lineId: "gid://shopify/LineItem/77", optionsMinor: 5000 });
    expect(calls.quote[0]).toMatchObject({ productId: "11539", variantId: "9", choiceIds: ["C1"] });
    expect(calls.record[0]).toMatchObject({ lineItemId: "gid://shopify/LineItem/77", quantity: 2, percent: 30, line: { productId: "11539", variantId: "9", title: "Celle Wardrobe", variantTitle: "3100" } });
    expect(svc.change.mock.calls[0][1]).not.toHaveProperty("configured");
  });
  it("adds nothing when the configurator refuses the choices", async () => {
    svc.variantProduct = vi.fn(async () => ({ productId: "11539" }));
    svc.quote = vi.fn(async () => ({ ok: false, errors: [{ code: "missing_required", group: "Colour" }] }));
    const res = await route.action({ request: post({ variantId: V, quantity: 1, configured: { choiceIds: [] } }), params: { id: "5" } });
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "choices_refused", errors: [{ code: "missing_required", group: "Colour" }] });
    expect(svc.change).not.toHaveBeenCalled();
  });
  it("still answers ok, with a warning, when the product went on but the options' price did not", async () => {
    svc.variantProduct = vi.fn(async () => ({ productId: "11539" }));
    svc.change = vi.fn(async () => ({ from: null, to: "Celle x 1 = £277.19", lineId: "gid://shopify/LineItem/77" }));
    svc.quote = vi.fn(async () => ({ ok: true, quote: { baseCents: 1, totalCents: 2, lines: [] } }));
    svc.record = vi.fn(async () => ({ ok: false, message: "no scope" }));
    const body = await (await route.action({ request: post({ variantId: V, quantity: 1, configured }), params: { id: "5" } })).json();
    expect(body.ok).toBe(true);
    expect(body.warning).toContain("no scope");
  });
  it("adds an ordinary product exactly as before, without asking the configurator", async () => {
    svc.quote = vi.fn();
    await route.action({ request: post({ variantId: V, quantity: 1 }), params: { id: "5" } });
    expect(svc.quote).not.toHaveBeenCalled();
  });
});
