import { describe, expect, it } from "vitest";
import { credentialsFor, dueSuppliers } from "./stock-fetch-rules.js";

const NOW = new Date("2027-01-10T12:00:00Z");
const hoursAgo = (h) => new Date(NOW.getTime() - h * 3600000);
const sup = (o) => ({ id: "s", active: true, legacyBrandId: 5, stockSource: "online", stockFrequency: "daily", stockFetchedAt: null, stockFetchTriedAt: null, stockFetchNow: false, ...o });

describe("which suppliers the worker fetches now", () => {
  it("takes online suppliers never fetched, and ones past their frequency", () => {
    const rows = [sup({ id: "never" }), sup({ id: "old", stockFetchedAt: hoursAgo(30) }), sup({ id: "fresh", stockFetchedAt: hoursAgo(5) }), sup({ id: "weekly", stockFrequency: "weekly", stockFetchedAt: hoursAgo(100) }), sup({ id: "3x", stockFrequency: "three_weekly", stockFetchedAt: hoursAgo(50) })];
    expect(dueSuppliers(rows, NOW).map((r) => r.id).sort()).toEqual(["3x", "never", "old"]);
  });
  it("skips email suppliers, frequency none, inactive and suppliers without a brand id", () => {
    const rows = [sup({ id: "mail", stockSource: "email" }), sup({ id: "none", stockFrequency: "none" }), sup({ id: "off", active: false }), sup({ id: "nobrand", legacyBrandId: null })];
    expect(dueSuppliers(rows, NOW)).toEqual([]);
  });
  it("waits three hours after a failed attempt", () => {
    expect(dueSuppliers([sup({ stockFetchTriedAt: hoursAgo(1) })], NOW)).toEqual([]);
    expect(dueSuppliers([sup({ stockFetchTriedAt: hoursAgo(4) })], NOW)).toHaveLength(1);
  });
  it("puts a person's request first and ignores the schedule, even with frequency none", () => {
    const rows = [sup({ id: "a" }), sup({ id: "asked", stockFrequency: "none", stockFetchedAt: hoursAgo(1), stockFetchNow: true })];
    expect(dueSuppliers(rows, NOW).map((r) => r.id)).toEqual(["asked", "a"]);
  });
  it("gives the connectors the login in the shape they read", () => {
    expect(credentialsFor("me", "pw")).toEqual({ username: "me", password: "pw", api_key: "pw", account: "me" });
    expect(credentialsFor(null, null)).toEqual({ username: "", password: "", api_key: "", account: "" });
  });
});
