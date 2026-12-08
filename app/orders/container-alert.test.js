import { describe, expect, it, vi } from "vitest";
import { ALERT_DAYS, alertHtml, listDueSoon, queueContainerAlerts } from "./container-alert.server.js";

const row = (n, vendor, name, date) => ({ containerNo: n, itemVendor: vendor, productName: name, expectedDate: new Date(date) });
const today = new Date("2026-12-08T09:00:00Z");

function fakeDb(byDay) {
  const created = [];
  return {
    created,
    containerStock: { findMany: vi.fn(async ({ where }) => byDay[where.expectedDate.gte.toISOString().slice(0, 10)] ?? []) },
    emailOutbox: { create: vi.fn(async ({ data }) => { created.push(data); return data; }), findMany: vi.fn(async () => []) },
  };
}

describe("container alert", () => {
  it("queues nothing when no alert address is saved", async () => {
    const db = fakeDb({ "2026-12-10": [row("9002", "HUMZ", "Chair", "2026-12-10T00:00:00Z")] });
    expect(await queueContainerAlerts(db, { shop: "s", today, config: { enabled: true, fromAddress: "o@x.com" } })).toEqual({ ok: false, code: "no_recipients" });
    expect(db.created).toHaveLength(0);
  });

  it("builds the old table and escapes text", () => {
    const html = alertHtml([row("9002", "HUMZ", "Chair <b>", "2026-12-10T00:00:00Z")]);
    expect(html).toContain("<th>Container No.</th>");
    expect(html).toContain("Container 9002");
    expect(html).toContain("Chair &lt;b&gt;");
    expect(html).toContain("10/12/2026");
  });

  it("looks 2 and 7 days ahead and queues one email per address for each day that has containers", async () => {
    const db = fakeDb({ "2026-12-10": [row("9002", "HUMZ", "Chair", "2026-12-10T00:00:00Z")] });
    const res = await queueContainerAlerts(db, { shop: "s", today, config: { enabled: true, fromAddress: "orders@x.com" }, to: ["a@x.com", "b@x.com"] });
    expect(ALERT_DAYS).toEqual([2, 7]);
    expect(res.queued).toBe(2);
    expect(res.days).toEqual([{ days: 2, date: "10/12/2026", rows: 1 }, { days: 7, date: "15/12/2026", rows: 0 }]);
    expect(db.created.map((d) => d.recipient)).toEqual(["a@x.com", "b@x.com"]);
    expect(db.created[0]).toMatchObject({ subject: "Container Date : 10/12/2026", kind: "container_alert", dedupeKey: "container-alert:10/12/2026:a@x.com", status: "queued" });
  });

  it("queues nothing when email is off or no containers are due", async () => {
    expect(await queueContainerAlerts(fakeDb({}), { shop: "s", today, config: { enabled: false } })).toEqual({ ok: false, code: "email_off" });
    const db = fakeDb({});
    const res = await queueContainerAlerts(db, { shop: "s", today, config: { enabled: true, fromAddress: "o@x.com" }, to: ["a@x.com"] });
    expect(res.queued).toBe(0);
    expect(db.created).toHaveLength(0);
  });

  it("lists the containers due in the next 7 days, one row per container and vendor, soonest first", async () => {
    const rows = [
      { ...row("9001", "HUMZ", "Chair", "2026-12-08T00:00:00Z"), id: "1" },
      { ...row("9002", "HUMZ", "Table", "2026-12-10T00:00:00Z"), id: "2" },
      { ...row("9002", "HUMZ", "Bed", "2026-12-10T00:00:00Z"), id: "3" },
      { ...row("9002", "HUMZ", "Desk", "2026-12-10T00:00:00Z"), id: "4" },
      { ...row("9002", "HUMZ", "Lamp", "2026-12-10T00:00:00Z"), id: "5" },
    ];
    const findMany = vi.fn(async () => rows);
    const out = await listDueSoon({ containerStock: { findMany } }, "s", today);
    expect(findMany.mock.calls[0][0].where.expectedDate.gte.toISOString()).toBe("2026-12-08T00:00:00.000Z");
    expect(findMany.mock.calls[0][0].where.expectedDate.lt.toISOString()).toBe("2026-12-16T00:00:00.000Z");
    expect(out).toEqual([
      { containerNo: "9001", itemVendor: "HUMZ", date: "08/12/2026", days: 0, items: 1, products: ["Chair"] },
      { containerNo: "9002", itemVendor: "HUMZ", date: "10/12/2026", days: 2, items: 4, products: ["Table", "Bed", "Desk"] },
    ]);
  });
});
