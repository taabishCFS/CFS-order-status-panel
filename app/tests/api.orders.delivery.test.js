import { beforeEach, describe, expect, it, vi } from "vitest";

let svc;
vi.mock("../db.server", () => ({ default: { deliveryBooking: { count: async () => 1 } } }));
vi.mock("../shopify.server", () => ({ authenticate: { admin: async () => ({ session: { shop: "s.myshopify.com", isOnline: true, onlineAccessInfo: { associated_user: { id: 9, first_name: "Sam", last_name: "Patel" } } }, admin: { graphql: "gql" }, cors: (r) => r }) } }));
vi.mock("../staff/permissions.server", () => ({ refusal: async () => null }));
vi.mock("../email/config.server", () => ({ readMailConfig: () => ({ enabled: true }) }));
vi.mock("../email/worker.server", () => ({ runEmailTick: async () => {} }));
vi.mock("../email/queue-order-emails.server", () => ({ queueOrderEmails: (...a) => svc.queue(...a) }));
vi.mock("../delivery/delivery-confirm.server", () => ({ confirmLink: () => "link", issueConfirmLink: async () => "real-link", writeOutcome: (...a) => svc.outcome(...a) }));
vi.mock("../delivery/delivery.server", () => ({
  bookDelivery: (...a) => svc.book(...a), markPartner: async () => ({ ok: true }), orderDelivery: async () => ({}), rescheduleDelivery: (...a) => svc.reschedule(...a),
}));
vi.mock("../orders/services.server", () => ({ addRescheduleCharge: async () => {} }));

const route = await import("../routes/api.orders.$id.delivery.jsx");
const post = (body) => new Request("https://app.test/api/orders/5/delivery", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const LINE = "gid://shopify/LineItem/1";

beforeEach(() => {
  svc = {
    queue: vi.fn(async () => ({ ok: true, to: "a@b.c", subject: "S", html: "<p>x</p>", rows: [{ kind: "customer", status: "queued" }] })),
    outcome: vi.fn(async () => ({ ok: true, changed: true })),
    book: vi.fn(async (_db, { request, queueEmail }) => { const sent = await queueEmail({ orderId: "o", lineIds: request.lineIds, date: request.date, amPm: request.amPm, drop: request.drop, partner: request.partner }); return { ok: true, saved: 1, email: sent.ok ? "queued" : sent.code }; }),
    reschedule: vi.fn(async () => ({ ok: true, cleared: 1, chargedMinor: 0, email: "not_requested" })),
  };
});

describe("Book & Email", () => {
  const body = (partner, extra = {}) => ({ action: "book", lineIds: [LINE], date: "2027-02-08", partner, emailCustomer: true, ...extra });
  it("previews the FedEx wording for a FedEx booking, and the usual confirm email for our own vans", async () => {
    await route.action({ request: post(body("FedEx", { preview: true })), params: { id: "5" } });
    expect(svc.queue.mock.calls[0][1].request.templateKey).toBe("delivery.fedex_booked");
    svc.queue.mockClear();
    await route.action({ request: post(body("CFS", { preview: true })), params: { id: "5" } });
    expect(svc.queue.mock.calls[0][1].request.templateKey).toBe("delivery.booking_confirmation");
  });
  it("sends the FedEx wording on send, with no confirm link, and keeps the usual email for other partners", async () => {
    await route.action({ request: post(body("FedEx")), params: { id: "5" } });
    expect(svc.queue.mock.calls[0][1].request).toMatchObject({ templateKey: "delivery.fedex_booked", extras: { confirmLink: "" } });
    svc.queue.mockClear();
    await route.action({ request: post(body("Pallet")), params: { id: "5" } });
    expect(svc.queue.mock.calls[0][1].request).toMatchObject({ templateKey: "delivery.booking_confirmation", extras: { confirmLink: "real-link" } });
  });
});

describe("Reschedule", () => {
  it("clears the customer's confirmed answer on the rescheduled lines", async () => {
    const res = await route.action({ request: post({ action: "reschedule", lineIds: [LINE], reason: "", emailCustomer: false, attempted: false, charge: "" }), params: { id: "5" } });
    expect(res.status).toBe(200);
    expect(svc.outcome.mock.calls[0][0]).toMatchObject({ orderId: "gid://shopify/Order/5", lineIds: [LINE], outcome: null });
  });
  it("still answers ok when the answer could not be cleared", async () => {
    svc.outcome = vi.fn(async () => { throw new Error("busy"); });
    expect((await route.action({ request: post({ action: "reschedule", lineIds: [LINE], reason: "", emailCustomer: false, attempted: false, charge: "" }), params: { id: "5" } })).status).toBe(200);
  });
});
