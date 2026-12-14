import { describe, expect, it } from "vitest";
import { chooseCase, readExpectedUpdate, updateBody } from "./expected-update.server.js";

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

describe("updateBody", () => {
  const body = (kind, siteCode = "CFS") => updateBody({ kind, firstName: "Sam <b>", orderNumber: "#1001", items: items(true), siteName: "Choice Furniture Superstore", siteCode });
  it("keeps the old wording and escapes the customer's name", () => {
    expect(body("normal")).toContain("expected to be in our warehouse");
    expect(body("normal")).toContain("Sam &lt;b&gt;");
    expect(body("refund")).toContain("refund you <strong>75%</strong>");
    const half = updateBody({ kind: "refund", firstName: "Sam", orderNumber: "#1001", items: items(true), siteName: "Choice Furniture Superstore", siteCode: "CFS", percent: 50 });
    expect(half).toContain("refund you <strong>50%</strong>");
    expect(half).toContain("remaining <strong>50%</strong>");
    expect(body("refund", "TFS")).not.toContain("75%");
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
