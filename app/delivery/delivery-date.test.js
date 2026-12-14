import { describe, expect, it } from "vitest";
import { datePage } from "./delivery-confirm-page.js";
import { chooseDate, dateChoices, readToken, requestedDates, scheduleLink } from "./delivery-date.server.js";

const shop = "s.myshopify.com";
const orderId = "gid://shopify/Order/1";
process.env.SHOPIFY_API_SECRET = "test-secret";
const token = () => new URL(scheduleLink(shop, orderId)).searchParams.get("t");

function fakeDb() {
  const history = [];
  const bookings = [];
  return {
    history,
    bookings,
    order: { findUnique: async () => ({ name: "#1", cancelledAt: null }) },
    orderLine: { findMany: async () => [{ lineId: "l1", quantity: 1 }] },
    deliveryHistory: { findMany: async () => history, create: async ({ data }) => history.push(data) },
    deliveryBooking: { upsert: async ({ create }) => bookings.push(create) },
  };
}

describe("delivery date page", () => {
  it("accepts only its own signed link", () => {
    expect(readToken(shop, token())).toBe(orderId);
    expect(readToken("other.myshopify.com", token())).toBeNull();
    expect(readToken(shop, `${token()}x`)).toBeNull();
  });

  it("offers weekdays from the old page's first day", () => {
    expect(dateChoices(new Date("2026-12-14T10:00:00Z"))[0]).toBe("2026-12-16"); // Monday + 2
    expect(dateChoices(new Date("2026-12-17T10:00:00Z"))[0]).toBe("2026-12-21"); // Thursday + 4
    expect(dateChoices(new Date("2026-12-18T10:00:00Z"))[0]).toBe("2026-12-23"); // Friday + 5
    expect(dateChoices(new Date("2026-12-14T10:00:00Z"))).not.toContain("2026-12-19");
  });

  it("shows a calendar where only the offered days can be picked", () => {
    const choices = dateChoices(new Date("2026-12-14T10:00:00Z")).map((value) => ({ value, label: value }));
    const html = datePage({ data: { state: "open", order: { name: "#1" }, choices }, token: "t", site: {}, formAction: "/a" });
    expect(html).toContain("December 2026");
    expect(html).toContain('value="2026-12-16"');
    expect(html).not.toContain('value="2026-12-19"');
    expect(html).not.toContain("{{");
  });

  it("records the requested date once and then the link expires", async () => {
    const db = fakeDb();
    const now = new Date("2026-12-14T10:00:00Z");
    const sent = [];
    const args = { shop, token: token(), date: "2026-12-16", now, queue: async (q) => sent.push(q) };
    expect(await chooseDate(db, { ...args, date: "2026-12-19" })).toEqual({ ok: false, code: "bad_date" });
    expect(await chooseDate(db, args)).toMatchObject({ ok: true, date: "2026-12-16" });
    expect(db.bookings[0]).toMatchObject({ partner: "FedEx" });
    expect(db.bookings[0].date).toBeUndefined();
    expect(requestedDates(db.history).get("l1")).toBe("2026-12-16");
    expect(sent).toEqual([{ orderId, lineIds: ["l1"], date: "16/12/2026" }]);
    expect(await chooseDate(db, args)).toEqual({ ok: false, code: "invalid" });
  });
});
