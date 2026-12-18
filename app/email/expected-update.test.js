import { describe, expect, it } from "vitest";
import { chooseCase, isDelayedItem, pastDeliveryTime, readExpectedUpdate, updateBody } from "./expected-update.server.js";

const items = (...delayed) => delayed.map((d) => ({ name: "Sofa", options: "", qty: 1, delayed: d, eta: "Approximate : Dec 20 2026" }));
const pick = (over) => chooseCase({ condition: "", items: items(false), fullyPaid: true, refundAlreadyOffered: false, ...over });

describe("chooseCase", () => {
  it("is normal with nothing delayed, a balance due, Normal Order, or a refund already offered", () => {
    expect(pick({})).toBe("normal");
    expect(pick({ items: items(true), fullyPaid: false })).toBe("normal");
    expect(pick({ items: items(true), condition: "NormalOrder" })).toBe("normal");
    expect(pick({ items: items(true), condition: "WaitForEntireOrder" })).toBe("normal");
    expect(pick({ items: items(true), refundAlreadyOffered: true })).toBe("normal");
  });
  it("offers the refund when every item is delayed, a part delivery when only some are", () => {
    expect(pick({ items: items(true, true) })).toBe("refund");
    expect(pick({ items: items(true, false) })).toBe("part");
    expect(pick({ items: items(true, false), condition: "OKForPartDelivery" })).toBe("normal");
  });
});

describe("isDelayedItem", () => {
  const base = { statusId: 3, orderedAt: "2026-12-16T07:00:00Z", leadDays: 56, expectedDate: "2027-01-05", refundCondition: false };
  it("is not late inside the quoted delivery time", () => expect(isDelayedItem(base)).toBe(false));
  it("is late when staff chose a refund condition, even inside the quoted time", () => {
    expect(isDelayedItem({ ...base, refundCondition: true })).toBe(true);
    expect(isDelayedItem({ ...base, refundCondition: true, expectedDate: null })).toBe(false);
  });
});

describe("updateBody", () => {
  const body = (kind, siteCode = "CFS") => updateBody({ kind, firstName: "Sam <b>", orderNumber: "#1001", items: items(true), siteName: "Choice Furniture Superstore", siteCode });
  it("keeps the old wording and escapes the customer's name", () => {
    expect(body("normal")).toContain("expected to be in our warehouse");
    expect(body("normal")).toContain("Sam &lt;b&gt;");
    expect(body("refund")).toContain("refund you <strong>75%</strong>");
    const half = updateBody({ kind: "refund", firstName: "Sam", orderNumber: "#1001", items: items(true), siteName: "Choice Furniture Superstore", siteCode: "CFS", percent: 50 });
    expect(half).toContain("refund you <strong>50%</strong>");
    expect(half).toContain("remaining <strong>50%</strong>");
    // every site uses the Choice wording for now
    expect(body("refund", "TFS")).toContain("refund you <strong>75%</strong>");
    expect(body("refund", "UD")).toContain("refund you <strong>75%</strong>");
    expect(body("part")).toContain("part delivery");
  });
});

describe("readExpectedUpdate", () => {
  it("needs known line ids and, to send, a key", () => {
    const lines = [{ id: "gid://shopify/LineItem/1", statusId: 10, expectedDate: "2026-12-20" }];
    expect(readExpectedUpdate({ action: "preview", lines }).value.lines[0]).toEqual({ id: lines[0].id, statusId: 10, expectedDate: "2026-12-20" });
    expect(readExpectedUpdate({ action: "send", lines }).error).toBe("bad_request");
    expect(readExpectedUpdate({ action: "preview", lines: [{ id: "x" }] }).error).toBe("bad_request");
  });
});

describe("pastDeliveryTime (the old page's late rule)", () => {
  // ordered 16 Dec 2026, delivery time 6-8 weeks = 56 days, plus 5 days: late after 15 Feb 2027
  const late = (expected) => pastDeliveryTime("2026-12-16T07:02:50Z", 56, expected);
  it("is late only when the expected date is after the order date + delivery time + 5 days", () => {
    expect(late("2027-02-15")).toBe(false);
    expect(late("2027-02-16")).toBe(true);
    expect(late("2027-02-05")).toBe(false);
  });
  it("is not late when the delivery time or the date is unknown", () => {
    expect(pastDeliveryTime("2026-12-16T07:02:50Z", undefined, "2027-06-01")).toBe(false);
    expect(pastDeliveryTime("2026-12-16T07:02:50Z", 56, null)).toBe(false);
    expect(pastDeliveryTime(null, 56, "2027-06-01")).toBe(false);
  });
});
