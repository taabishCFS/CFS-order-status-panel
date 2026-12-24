import { beforeEach, describe, expect, it, vi } from "vitest";

let admin;
let allowed = true;
let svc;
vi.mock("../staff/permissions.server", () => ({ can: async () => allowed, refusal: async () => (allowed ? null : { error: "no_permission", message: "You do not have the permission. Ask a manager." }) }));
vi.mock("../shopify.server", () => ({ authenticate: { admin: (...a) => admin(...a) } }));
vi.mock("../db.server", () => ({ default: { marker: "db", supportEvent: { create: async () => ({}) }, supportTicket: { findFirst: async () => ({ id: "T1" }) } } }));
vi.mock("../support/ticket-photos.server", async (orig) => ({ ...(await orig()), ticketPhotos: async () => [] }));
vi.mock("../orders/scoped-db.server", () => ({ scopedDb: async (d) => d }));
vi.mock("../support/tickets.server", () => ({
  listTickets: (...a) => svc.list(...a),
  createManualTicket: (...a) => svc.create(...a),
  getTicket: (...a) => svc.get(...a),
  noteOpened: async () => true,
  changeTicket: (...a) => svc.change(...a),
  parseTicketParams: (sp) => ({ tab: sp.get("tab") ?? "active" }),
}));

const list = await import("../routes/api.support-tickets.jsx");
const one = await import("../routes/api.support-tickets.$id.jsx");

const session = () => ({ shop: "s.myshopify.com", isOnline: true, onlineAccessInfo: { associated_user: { id: 9, first_name: "Sam", last_name: "Patel" } } });
const post = (body) => new Request("https://app.test/api/support-tickets", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

beforeEach(() => {
  allowed = true;
  admin = async () => ({ session: session(), cors: (r) => r });
  svc = {
    list: vi.fn(async () => ({ rows: [], total: 0 })),
    create: vi.fn(async () => ({ ok: true, ticketId: "t1", created: true })),
    get: vi.fn(async (_d, _s, id) => (id === "t1" ? { ticket: { id: "t1" } } : null)),
    change: vi.fn(async () => ({ ok: true })),
  };
});

describe("support tickets routes", () => {
  it("lists tickets with the filters from the address, for the signed-in store", async () => {
    const res = await list.loader({ request: new Request("https://app.test/api/support-tickets?tab=mine") });
    expect(res.status).toBe(200);
    expect(svc.list.mock.calls[0][1]).toBe("s.myshopify.com");
    expect(svc.list.mock.calls[0][2]).toEqual({ tab: "mine" });
  });

  it("logs a ticket only for a verified staff member who may work tickets", async () => {
    expect((await list.action({ request: post({ subject: "x" }) })).status).toBe(200);
    expect(svc.create).toHaveBeenCalledTimes(1);
    allowed = false;
    expect((await list.action({ request: post({ subject: "x" }) })).status).toBe(403);
    allowed = true;
    admin = async () => ({ session: { shop: "s.myshopify.com", isOnline: false }, cors: (r) => r });
    expect((await list.action({ request: post({ subject: "x" }) })).status).toBe(403);
    expect(svc.create).toHaveBeenCalledTimes(1);
  });

  it("turns a refusal from the logic into a 400 with its code", async () => {
    svc.create = vi.fn(async () => ({ ok: false, error: "bad_email" }));
    const res = await list.action({ request: post({}) });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "bad_email" });
  });

  it("reads one ticket, answers 404 for a missing one, and changes it only with permission", async () => {
    expect((await one.loader({ request: new Request("https://app.test/x"), params: { id: "t1" } })).status).toBe(200);
    expect((await one.loader({ request: new Request("https://app.test/x"), params: { id: "zz" } })).status).toBe(404);
    expect((await one.action({ request: post({ action: "take" }), params: { id: "t1" } })).status).toBe(200);
    expect(svc.change.mock.calls[0][2]).toBe("t1");
    allowed = false;
    expect((await one.action({ request: post({ action: "take" }), params: { id: "t1" } })).status).toBe(403);
    allowed = true;
    svc.change = vi.fn(async () => ({ ok: false, error: "no_ticket" }));
    expect((await one.action({ request: post({ action: "take" }), params: { id: "t1" } })).status).toBe(404);
  });

  it("will not log a ticket about damage, a replacement or a missing item without photos, but a plain enquiry needs none", async () => {
    const base = { mailboxId: "m1", customerEmail: "a@b.com", subject: "Broken leg", bodyText: "hi" };
    for (const topic of ["damage", "replacement", "missing"]) {
      const res = await list.action({ request: post({ ...base, topic }) });
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe("photos_needed");
    }
    expect(svc.create).not.toHaveBeenCalled();
    expect((await list.action({ request: post({ ...base, topic: "delivery" }) })).status).toBe(200);
    expect(svc.create).toHaveBeenCalledTimes(1);
  });
});
