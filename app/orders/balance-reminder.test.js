import { describe, expect, it, vi } from "vitest";
import { allInStock, orderIdsToChase, queueBalanceReminder, reminderContent, runBalanceReminders } from "./balance-reminder.server.js";

vi.mock("../email/seed/index.server.js", () => ({ ensureSeeded: async () => {} }));

const site = { name: "Choice Furniture Superstore", phone: "0116-296-3800", fromName: "Customer Service CFS UK", serviceEmail: "customerservice@cfsonline.co.uk" };
const order = { orderId: "gid://shopify/Order/1", name: "#1044", customerName: "Test Client", email: "client@example.com", site: "CFS", createdAt: new Date("2026-12-08T10:00:00Z"), totalMinor: 69800, outstandingMinor: 14900 };
const config = { enabled: true, fromAddress: "orders@x.com" };
const payGraphql = (url) => async () => ({ json: async () => ({ data: { order: { paymentCollectionDetails: { additionalPaymentCollectionUrl: url } } } }) });

function fakeDb(o = order) {
  const created = [];
  return {
    created,
    order: { findUnique: async () => o, findMany: async () => [o] },
    emailSite: { findUnique: async () => site },
    emailTemplate: { findUnique: async () => null },
    orderLine: { findMany: async () => [{ orderId: o.orderId, lineStatusId: 4 }, { orderId: o.orderId, lineStatusId: 6 }] },
    emailOutbox: { create: async ({ data }) => { created.push(data); return data; }, findMany: async () => [] },
  };
}

describe("balance reminder", () => {
  it("chases only when every counting line is In Stock", () => {
    expect(allInStock([4, 4])).toBe(true);
    expect(allInStock([4, 6, 9])).toBe(true);
    expect(allInStock([4, 3])).toBe(false);
    expect(allInStock([4, null])).toBe(false);
    expect(allInStock([6, 9])).toBe(false);
    expect(allInStock([])).toBe(false);
  });

  it("writes the old wording with the amounts and Shopify's pay link", () => {
    const { subject, html } = reminderContent({ site, order, payUrl: "https://shop/pay?x=1&y=2" });
    expect(subject).toBe("Gentle Reminder: Balance Payment, 1044");
    expect(html).toContain("Dear Test Client,");
    expect(html).toContain("Order Value : £698.00");
    expect(html).toContain("Deposit Paid : £549.00");
    expect(html).toContain("Balance Outstanding : £149.00");
    expect(html).toContain('href="https://shop/pay?x=1&amp;y=2"');
    expect(html).toContain("Click Here &amp; Pay");
    expect(reminderContent({ site, order, payUrl: null }).html).toContain("Please contact us to pay your outstanding balance.");
  });

  it("queues the customer email plus the customer service and admin copies (admin addresses come from the settings)", async () => {
    const db = fakeDb();
    const r = await queueBalanceReminder(db, { shop: "s", orderId: order.orderId, graphql: payGraphql("https://pay"), config, actor: { id: "u", name: "Sam" }, copyTo: ["admin@x.com"] });
    expect(r).toMatchObject({ ok: true, queued: 3, payLink: true });
    expect(db.created.map((d) => [d.kind, d.recipient])).toEqual([["customer", "client@example.com"], ["internal_copy", "customerservice@cfsonline.co.uk"], ["internal_copy", "admin@x.com"]]);
    expect(db.created[0].html).toContain("https://pay");
    expect(db.created[1].subject).toBe("Gentle Reminder: Balance Payment, 1044 : client@example.com");
  });

  it("refuses when email is off, there is no balance or no customer address", async () => {
    expect((await queueBalanceReminder(fakeDb(), { shop: "s", orderId: "o", graphql: payGraphql(null), config: { enabled: false } })).code).toBe("email_off");
    expect((await queueBalanceReminder(fakeDb({ ...order, outstandingMinor: 0 }), { shop: "s", orderId: "o", graphql: payGraphql(null), config })).code).toBe("no_balance");
    expect((await queueBalanceReminder(fakeDb({ ...order, email: "" }), { shop: "s", orderId: "o", graphql: payGraphql(null), config })).code).toBe("no_customer_email");
  });

  it("automatic sends are once a week per order; the button always sends", async () => {
    const keys = async (mode, now) => { const db = fakeDb(); await queueBalanceReminder(db, { shop: "s", orderId: "o", graphql: payGraphql(null), config, mode, now }); return db.created[0].dedupeKey; };
    const t = new Date("2026-12-08T09:00:00Z");
    expect(await keys("auto", t)).toBe(await keys("auto", new Date(t.getTime() + 3600_000)));
    expect(await keys("manual", t)).not.toBe(await keys("manual", new Date(t.getTime() + 1000)));
  });

  it("the daily job finds only the orders that qualify", async () => {
    const db = fakeDb();
    expect(await orderIdsToChase(db, "s")).toEqual([order.orderId]);
    const res = await runBalanceReminders(db, { shop: "s", graphql: payGraphql("https://pay"), config });
    expect(res).toEqual({ looked: 1, queued: 1, skipped: 0 });
    const none = fakeDb(); none.orderLine.findMany = async () => [{ orderId: order.orderId, lineStatusId: 3 }];
    expect(await orderIdsToChase(none, "s")).toEqual([]);
  });

  it("with no admin copy address saved, only customer service is copied", async () => {
    const db = fakeDb();
    await queueBalanceReminder(db, { shop: "s", orderId: order.orderId, graphql: payGraphql(null), config });
    expect(db.created.map((d) => d.recipient)).toEqual(["client@example.com", "customerservice@cfsonline.co.uk"]);
  });
});
