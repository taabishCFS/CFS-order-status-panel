import { describe, expect, it } from "vitest";
import { expectedDateFrom, leadDays } from "./lead-time.js";
import { lineLeadDays, setLeadTimeDates } from "./lead-time.server.js";

describe("delivery time", () => {
  it("takes the upper end, in weeks or days", () => {
    expect(leadDays("2-4 Weeks")).toBe(28);
    expect(leadDays("2–3 weeks")).toBe(21);
    expect(leadDays("3 to 5 Days")).toBe(5);
    expect(leadDays("3-5 days")).toBe(5);
    expect(leadDays("1 Week")).toBe(7);
    expect(leadDays("Next Day")).toBe(2);
    expect(leadDays("COMING SOON")).toBeNull();
    expect(leadDays(undefined)).toBeNull();
  });
  it("counts from the order's UK date", () => {
    expect(expectedDateFrom("2026-12-14T10:00:00Z", "2-4 Weeks")).toBe("2027-01-11");
    expect(expectedDateFrom("2026-06-14T23:30:00Z", "3-5 Days")).toBe("2026-06-20");
    expect(expectedDateFrom("2026-12-14T10:00:00Z", "")).toBeNull();
  });
});

describe("setLeadTimeDates", () => {
  const nodes = [{ id: "a", product: { leadTime: { value: "2-4 Weeks" } } }, { id: "b", product: { leadTime: { value: "3-5 Days" } } }, { id: "c", product: null }];
  const graphql = async () => ({ json: async () => ({ data: { order: { createdAt: "2026-12-14T10:00:00Z", lineItems: { nodes } } } }) });
  const run = async (state, more = {}) => {
    let saved = null;
    const deps = { load: async () => ({ state, digest: "d" }), commit: async (_id, _current, next) => { saved = next; return { ok: true }; }, sync: async () => {}, now: () => "2026-12-14T10:00:01Z" };
    const count = await setLeadTimeDates({}, { shop: "s", graphql, orderId: "o", deps, ...more });
    return { count, saved };
  };

  it("dates each item that has a delivery time", async () => {
    const { count, saved } = await run({ lines: {}, history: [] });
    expect(count).toBe(2);
    expect(saved.expected.a.date).toBe("2027-01-11");
    expect(saved.expected.b.date).toBe("2026-12-19");
    expect(saved.expected.c).toBeUndefined();
  });
  it("never replaces a date already set", async () => {
    const { count, saved } = await run({ lines: {}, history: [], expected: { a: { date: "2026-12-30" }, b: { date: null } } });
    expect(count).toBe(0);
    expect(saved).toBeNull();
  });
  it("dates only the lines asked for, counting from the given day (a product added later)", async () => {
    const { count, saved } = await run({ lines: {}, history: [] }, { onlyLineIds: ["a"], from: "2026-12-17T09:00:00Z" });
    expect(count).toBe(1);
    expect(saved.expected.a.date).toBe("2027-01-14");
    expect(saved.expected.b).toBeUndefined();
  });
  it("gives each line's delivery time in days, leaving out lines with none", async () => {
    expect(await lineLeadDays(graphql, "o")).toEqual({ a: 28, b: 5 });
  });
});
