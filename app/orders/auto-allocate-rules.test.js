import { describe, expect, it } from "vitest";
import { containerLineEligible, freeLineEligible, isClearanceLine, planContainerLine, planFreeStock, whsInText } from "./auto-allocate-rules.js";

const line = (o = {}) => ({ quantity: 2, vendor: "Actona", title: "Bed", sku: "BED-1", lineStatusId: 3, ...o });
const stock = (o = {}) => ({ id: "s1", qty: 5, brand: "Actona", whs: "FSS1", ...o });

describe("who the jobs look at", () => {
  it("free stock job: not HUMZ, listed statuses only, needs a product code, no insurance, no return orders", () => {
    expect(freeLineEligible(line(), "#1001")).toBe(true);
    expect(freeLineEligible(line({ vendor: "HUMZ" }), "#1001")).toBe(false);
    expect(freeLineEligible(line({ vendor: "Urban Deco" }), "#1001")).toBe(false);
    expect(freeLineEligible(line({ lineStatusId: 4 }), "#1001")).toBe(false); // In Stock was removed from the old list
    for (const s of [1, 3, 51, 12, 57, 10, 35, 16, 43, 5]) expect(freeLineEligible(line({ lineStatusId: s }), "#1001")).toBe(true);
    expect(freeLineEligible(line({ sku: " " }), "#1001")).toBe(false);
    expect(freeLineEligible(line({ title: "Insurance cover" }), "#1001")).toBe(false);
    expect(freeLineEligible(line(), "R1234")).toBe(false);
  });
  it("container job: HUMZ only, statuses 1 and 3 only, no slash in the code", () => {
    expect(containerLineEligible(line({ vendor: "HUMZ" }), "#1")).toBe(true);
    expect(containerLineEligible(line({ vendor: "Urban Deco" }), "#1")).toBe(true);
    expect(containerLineEligible(line({ vendor: "Actona" }), "#1")).toBe(false);
    expect(containerLineEligible(line({ vendor: "Actona" }), "#1", new Set(["actona"]))).toBe(true);
    expect(containerLineEligible(line({ vendor: "HUMZ", lineStatusId: 43 }), "#1")).toBe(false);
    expect(containerLineEligible(line({ vendor: "HUMZ", sku: "A/B" }), "#1")).toBe(false);
  });
});

describe("whsInText", () => {
  it("matches the whole code only", () => {
    expect(whsInText("Bed - FSS15756", "FSS15756")).toBe(true);
    expect(whsInText("Bed - FSS15756", "FSS1575")).toBe(false);
    expect(whsInText("Bed", "")).toBe(false);
  });
});

describe("planFreeStock", () => {
  it("already covered: status 43, nothing to write when it is already 43", () => {
    expect(planFreeStock(line({ lineStatusId: 3 }), 2, [stock()])).toMatchObject({ kind: "done", status: 43, skip: false });
    expect(planFreeStock(line({ lineStatusId: 43 }), 2, [stock()])).toMatchObject({ kind: "done", skip: true });
  });
  it("no stock: nothing changes", () => expect(planFreeStock(line(), 0, [])).toEqual({ kind: "nostock" }));
  it("full: 43; short: 5", () => {
    expect(planFreeStock(line(), 0, [stock()])).toMatchObject({ kind: "give", status: 43, short: 0, pieces: [{ stockId: "s1", qty: 2 }] });
    expect(planFreeStock(line({ quantity: 4 }), 0, [stock({ qty: 1 })])).toMatchObject({ status: 5, short: 3 });
  });
  it("only the line's own brand, never another brand", () => expect(planFreeStock(line(), 0, [stock({ brand: "Other" })])).toEqual({ kind: "nostock" }));
  it("a clearance line (name says Clearance) takes the product from any brand, oldest first", () => {
    const p = planFreeStock(line({ title: "Bed - Clearance", quantity: 2 }), 0, [stock({ id: "a", brand: "X", qty: 1 }), stock({ id: "b", brand: "Y", qty: 5 })]);
    expect(p.pieces.map((x) => [x.stockId, x.qty])).toEqual([["a", 1], ["b", 1]]);
  });
  it("any vendor's item can be clearance: the vendor does not decide it", () => {
    expect(isClearanceLine({ title: "Oak Table - CLEARANCE", vendor: "Actona" })).toBe(true);
    expect(isClearanceLine({ title: "Oak Table", vendor: "Clearance" })).toBe(false);
  });
  it("the exact unit named in the title goes first, whatever its brand", () => {
    const p = planFreeStock(line({ title: "Bed - FSS9" }), 0, [stock({ id: "own" }), stock({ id: "exact", brand: "Other", whs: "FSS9", qty: 1 })]);
    expect(p.pieces[0]).toMatchObject({ stockId: "exact", qty: 1, source: "exact unit in title" });
  });
});

describe("planContainerLine", () => {
  const TODAY = "2026-12-05";
  const c = (o = {}) => ({ id: "c1", qty: 5, expectedDate: new Date("2026-11-01T12:00:00Z"), containerNo: "1", createdAt: new Date("2026-10-01"), ...o });
  const none = { past: 0, future: 0 };
  it("already mapped: nothing to do", () => expect(planContainerLine(line(), 2, none, [c()], TODAY)).toEqual({ kind: "mapped" }));
  it("no container stock: Due In Stock (57)", () => expect(planContainerLine(line(), 0, none, [], TODAY)).toMatchObject({ status: 57, short: 2 }));
  it("all from a container that has arrived: 43", () => expect(planContainerLine(line(), 0, none, [c()], TODAY)).toMatchObject({ status: 43 }));
  it("all from a container still to come: Container Stock (40)", () => expect(planContainerLine(line(), 0, none, [c({ expectedDate: new Date("2027-02-01T12:00:00Z") })], TODAY)).toMatchObject({ status: 40 }));
  it("arrived containers are used first, then the soonest to come; mixed is Part Order In Stock (5)", () => {
    const p = planContainerLine(line({ quantity: 3 }), 0, none, [c({ id: "later", expectedDate: new Date("2027-03-01T12:00:00Z"), qty: 9 }), c({ id: "soon", expectedDate: new Date("2027-01-01T12:00:00Z"), qty: 9 }), c({ id: "here", qty: 1 })], TODAY);
    expect(p.pieces.map((x) => [x.containerStockId, x.qty])).toEqual([["here", 1], ["soon", 2]]);
    expect(p.status).toBe(5);
  });
  it("short remains: 5; earlier allocations count towards the mix", () => {
    expect(planContainerLine(line({ quantity: 4 }), 0, none, [c({ qty: 1 })], TODAY)).toMatchObject({ status: 5, short: 3 });
    expect(planContainerLine(line(), 1, { past: 0, future: 1 }, [c({ qty: 1 })], TODAY)).toMatchObject({ status: 5, short: 0 });
  });
});
