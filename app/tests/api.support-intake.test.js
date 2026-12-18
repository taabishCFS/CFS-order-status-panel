import { beforeEach, describe, expect, it, vi } from "vitest";

let svc;
vi.mock("../db.server", () => ({ default: { marker: "db" } }));
vi.mock("../orders/scoped-db.server", () => ({ scopedDb: async (d) => d }));
vi.mock("../settings/store-setup.server", () => ({ hubShop: async () => svc.hub }));
vi.mock("../support/intake.server", async (orig) => ({ ...(await orig()), intakeForm: (...a) => svc.intake(...a) }));

const route = await import("../routes/api.support-intake.jsx");
const post = (body, token) => new Request("https://app.test/api/support-intake", { method: "POST", headers: { "content-type": "application/json", ...(token ? { "x-support-token": token } : {}) }, body: typeof body === "string" ? body : JSON.stringify(body) });

beforeEach(() => {
  process.env.SUPPORT_INTAKE_TOKEN = "secret-token";
  svc = { hub: "hub.myshopify.com", intake: vi.fn(async () => ({ ok: true, created: true })) };
});

describe("POST /api/support-intake", () => {
  it("makes a ticket for a form with the right token, on the hub", async () => {
    const res = await route.action({ request: post({ email: "a@b.co", message: "hi" }, "secret-token") });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, created: true, duplicate: false, skipped: null });
    expect(svc.intake.mock.calls[0][1]).toBe("hub.myshopify.com");
  });
  it("refuses a missing or wrong token, and says so when no token is set up", async () => {
    expect((await route.action({ request: post({ email: "a@b.co" }) })).status).toBe(401);
    expect((await route.action({ request: post({ email: "a@b.co" }, "wrong") })).status).toBe(401);
    delete process.env.SUPPORT_INTAKE_TOKEN;
    expect((await route.action({ request: post({}, "x") })).status).toBe(503);
    expect(svc.intake).not.toHaveBeenCalled();
  });
  it("answers 400 for bad json or a refused form, and 405 for other methods", async () => {
    expect((await route.action({ request: post("{nope", "secret-token") })).status).toBe(400);
    svc.intake = vi.fn(async () => ({ ok: false, error: "bad_email" }));
    const res = await route.action({ request: post({ email: "x" }, "secret-token") });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "bad_email" });
    expect((await route.action({ request: new Request("https://app.test/x", { method: "GET" }) })).status).toBe(405);
  });
});
