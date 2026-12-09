import { describe, expect, it } from "vitest";
import { brandName, orderedByHand, readSupplierRows } from "./supplier-import.js";

describe("brandName", () => {
  it("drops the bracketed part and tidies spaces", () => {
    expect(brandName("Actona Group (Moda)")).toBe("Actona Group");
    expect(brandName("  Axis  (Asir Group) ")).toBe("Axis");
    expect(brandName("Alexander Rose")).toBe("Alexander Rose");
  });
});

describe("orderedByHand", () => {
  it("reads WEBSITE as by hand and ORDER FORM as emailed, blank as leave alone, anything else as unknown", () => {
    expect(orderedByHand("WEBSITE")).toBe(true);
    expect(orderedByHand(" Order Form ")).toBe(false);
    expect(orderedByHand("")).toBeUndefined();
    expect(orderedByHand("NONE")).toBeUndefined();
    expect(orderedByHand("carrier pigeon")).toBeNull();
  });
});

describe("readSupplierRows", () => {
  it("builds one change per brand, matching known brands in any case", () => {
    const { changes, rejected, unchanged } = readSupplierRows([
      { line: 2, brand: "Actona Group (Moda)", email: "CustomerSupportUK@actonagroup.com", process: "WEBSITE" },
      { line: 3, brand: "alexander rose", email: "orders@alexander-rose.co.uk; sales@alexander-rose.co.uk", cc: "me@cfs.test", process: "ORDER FORM", address: " Unit 1 " },
      { line: 4, brand: "Nothing New" },
    ], ["Alexander Rose"]);
    expect(changes).toEqual([
      { brand: "Actona Group", email: "customersupportuk@actonagroup.com", handOrdered: true },
      { brand: "Alexander Rose", email: "orders@alexander-rose.co.uk, sales@alexander-rose.co.uk", cc: "me@cfs.test", handOrdered: false, address: "Unit 1" },
    ]);
    expect(rejected).toEqual([]);
    expect(unchanged).toBe(1);
  });
  it("rejects a bad email, an unknown process and a blank brand, naming the line", () => {
    const { changes, rejected } = readSupplierRows([
      { line: 2, brand: "A", email: "not-an-email" },
      { line: 3, brand: "B", email: "b@b.com", process: "pigeon" },
      { line: 4, brand: " " },
      { line: 5, brand: "C", cc: "bad" },
    ]);
    expect(changes).toEqual([]);
    expect(rejected.map((r) => r.line)).toEqual([2, 3, 4, 5]);
  });
  it("merges two rows for the same brand", () => {
    const { changes } = readSupplierRows([{ line: 2, brand: "A", email: "a@a.com" }, { line: 3, brand: "A (x)", process: "WEBSITE" }]);
    expect(changes).toEqual([{ brand: "A", email: "a@a.com", handOrdered: true }]);
  });
});
