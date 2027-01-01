import { describe, expect, it } from "vitest";
import { IN, OUT, buildSupplierMap, cleanDeliveryTime, detectMatchKey, latestDate, normaliseDate, normalizeCode, planStock, readListRows, resolveStock, setSize, soldInMultiples } from "./stock-rules.js";

const TODAY = new Date("2027-01-10T09:00:00Z");

describe("codes", () => {
  it("compares codes without hyphens, spaces or case, but keeps the set slash", () => {
    expect(normalizeCode("PRV-TB5/HD310")).toBe("PRVTB5/HD310");
    expect(normalizeCode(" prv tb5 / hd310 ")).toBe("PRVTB5/HD310");
    expect(normalizeCode("MINI CTBR 05")).toBe(normalizeCode("MINI CTBR05"));
    expect(normalizeCode(null)).toBe("");
  });
});

describe("normaliseDate", () => {
  it("reads the ways suppliers write dates", () => {
    expect(normaliseDate("2027-02-28", TODAY)).toBe("2027-02-28");
    expect(normaliseDate("28/02/2027", TODAY)).toBe("2027-02-28");
    expect(normaliseDate("28-02-27", TODAY)).toBe("2027-02-28");
    expect(normaliseDate("2027-02-28 00:00:00", TODAY)).toBe("2027-02-28");
    expect(normaliseDate("28 Feb 2027", TODAY)).toBe("2027-02-28");
    expect(normaliseDate("February 28, 2027", TODAY)).toBe("2027-02-28");
    expect(normaliseDate("July 2027", TODAY)).toBe("2027-07-01");
    expect(normaliseDate("ETA 04/07/2027 (subject to change)", TODAY)).toBe("2027-07-04");
    expect(normaliseDate("5th of March 2027", TODAY)).toBe("2027-03-05");
  });
  it("reads Early, Mid and End of a month, and moves a month that has gone to next year", () => {
    expect(normaliseDate("Early March", TODAY)).toBe("2027-03-10");
    expect(normaliseDate("Mid March", TODAY)).toBe("2027-03-20");
    expect(normaliseDate("End of February", TODAY)).toBe("2027-02-28");
    expect(normaliseDate("Mid January", TODAY)).toBe("2027-01-20");
    expect(normaliseDate("Mid December", TODAY)).toBe("2027-12-20");
    expect(normaliseDate("Mid June 2028", TODAY)).toBe("2028-06-20");
    const late = new Date("2027-10-01T00:00:00Z");
    expect(normaliseDate("Mid March", late)).toBe("2028-03-20");
  });
  it("gives blank for anything that is not a date", () => {
    for (const v of ["", "NA", "n/a", "-", "soon", "31/02/2027", null]) expect(normaliseDate(v, TODAY)).toBe("");
  });
  it("finds the latest date", () => {
    expect(latestDate(["01/03/2027", "Mid April", "junk"], TODAY)).toBe("2027-04-20");
    expect(latestDate([], TODAY)).toBe("");
  });
});

describe("resolveStock", () => {
  it("lets a number on hand decide, clamping negatives", () => {
    expect(resolveStock({ onHand: "5" }, TODAY)).toMatchObject({ usable: true, qty: 5, status: IN });
    expect(resolveStock({ onHand: "0" }, TODAY)).toMatchObject({ qty: 0, status: OUT });
    expect(resolveStock({ onHand: "-3" }, TODAY)).toMatchObject({ qty: 0, status: OUT });
    expect(resolveStock({ onHand: "1,200" }, TODAY).qty).toBe(1200);
  });
  it("uses the supplier's own status when there is no number, and keeps the quantity unknown", () => {
    expect(resolveStock({ onHand: "", status: "in stock" }, TODAY)).toMatchObject({ usable: true, qty: null, status: IN });
    expect(resolveStock({ status: "Low Stock" }, TODAY)).toMatchObject({ usable: true, qty: null, status: IN });
    expect(resolveStock({ status: " limited  stock " }, TODAY)).toMatchObject({ status: IN });
    expect(resolveStock({ status: "PRE ORDER" }, TODAY)).toMatchObject({ usable: true, qty: null, status: OUT });
    expect(resolveStock({}, TODAY).usable).toBe(false);
  });
  it("forces a row out of stock when its restock date has passed, but never a row that is in stock", () => {
    expect(resolveStock({ onHand: "0", nextDate: "01/01/2027" }, TODAY)).toMatchObject({ status: OUT, qty: 0 });
    expect(resolveStock({ status: "OUT OF STOCK", nextDate: "01/01/2027" }, TODAY)).toMatchObject({ status: OUT, qty: null });
    expect(resolveStock({ onHand: "12", nextDate: "09/01/2027" }, TODAY)).toMatchObject({ status: IN, qty: 12 });
  });
});

describe("set codes", () => {
  const rows = [{ code: "RUSEXT", onHand: "4" }, { code: "RUSCH", onHand: "2" }, { code: "ODD", onHand: "0", nextDate: "01/03/2027" }, { code: "RUSB", onHand: "0", nextDate: "01/04/2027" }];
  it("builds a set from its parts: lowest quantity, in stock only when every part is, latest date of the parts not in stock", () => {
    const map = buildSupplierMap(rows, ["RUSEXT/RUSCH", "ODD/RUSB", "RUSEXT/MISSING"], TODAY);
    expect(map.get("RUSEXT/RUSCH")).toMatchObject({ onHand: "2", status: IN });
    expect(map.get("ODD/RUSB")).toMatchObject({ onHand: "0", status: OUT, nextDate: "2027-04-01" });
    expect(map.has("RUSEXT/MISSING")).toBe(false);
  });
});

describe("sizes and multiples", () => {
  it("reads the set size of an option", () => {
    expect(setSize("Oak / 2 Chairs")).toBe(2);
    expect(setSize("12 Stools")).toBe(12);
    expect(setSize("Large")).toBe(1);
  });
  it("spots a title sold in multiples", () => {
    expect(soldInMultiples("2 x Oak Chair")).toBe(true);
    expect(soldInMultiples("2x Oak Chair")).toBe(true);
    expect(soldInMultiples("Oak Chair 2 x")).toBe(false);
  });
  it("keeps a lead time as written unless it is an image link", () => {
    expect(cleanDeliveryTime(" 7-14 Days ")).toBe("7-14 Days");
    expect(cleanDeliveryTime("https://x/y.jpg")).toBe("");
  });
});

const item = (over = {}) => ({
  variantId: "v1", productId: "p1", sku: "UD-1", title: "Brown", productTitle: "Saint Bed", option: "Brown / 3ft",
  codes: { variantCode: "S01", productCode: "S01", sku: "UD-1" }, current: { qty: 0, status: OUT, dueDate: "NA", delivery: "" }, productCurrent: { status: OUT, dueDate: "NA", delivery: "" }, ...over,
});

describe("planStock", () => {
  it("changes only what differs, and writes the lead time only when in stock", () => {
    const p = planStock([item()], [{ code: "S01", onHand: "7" }], { leadTime: "7-14 Days", today: TODAY });
    expect(p.changes).toHaveLength(1);
    expect(p.changes[0].write).toEqual({ qty: 7, status: IN, delivery: "7-14 Days" });
    expect(p.counts).toMatchObject({ matched: 1, changed: 1, notInList: 0, notInShopify: 0 });
    expect(p.products[0]).toMatchObject({ status: IN, dueDate: "NA", delivery: "7-14 Days" });
  });
  it("leaves a variant alone when the list agrees with Shopify", () => {
    const p = planStock([item({ current: { qty: 7, status: IN, dueDate: "NA", delivery: "7-14 Days" } })], [{ code: "S01", onHand: "7" }], { leadTime: "7-14 Days", today: TODAY });
    expect(p.changes).toHaveLength(0);
    expect(p.unchanged).toHaveLength(1);
  });
  it("writes a restock date only for a variant that is out of stock, in the future and within a year", () => {
    const rows = (d) => [{ code: "S01", onHand: "0", nextDate: d }];
    expect(planStock([item()], rows("01/03/2027"), { today: TODAY }).changes[0].write.dueDate).toBe("2027-03-01");
    expect(planStock([item()], rows("01/03/2031"), { today: TODAY }).changes).toHaveLength(0); // too far: NA, as it already is
    expect(planStock([item()], rows("01/03/2027"), { today: TODAY }).products[0]).toMatchObject({ status: OUT, dueDate: "2027-03-01" });
  });
  it("splits stock by set size and gives no date when only the bigger sets run out", () => {
    const two = item({ variantId: "a", option: "2 Chairs", codes: { variantCode: "CH", productCode: "CH", sku: "A" }, current: { qty: 0, status: OUT, dueDate: "NA", delivery: "" } });
    const six = item({ variantId: "b", option: "6 Chairs", codes: { variantCode: "CH", productCode: "CH", sku: "B" }, current: { qty: 0, status: OUT, dueDate: "NA", delivery: "" } });
    const p = planStock([two, six], [{ code: "CH", onHand: "5", nextDate: "01/03/2027" }], { today: TODAY });
    const by = Object.fromEntries([...p.changes, ...p.unchanged].map((c) => [c.item.variantId, c]));
    expect(by.a).toMatchObject({ qty: 2, status: IN });
    expect(by.b).toMatchObject({ qty: 0, status: OUT, dueDate: "NA" });
  });
  it("puts a single unit of a 'sold in multiples' product out of stock", () => {
    const p = planStock([item({ productTitle: "2 x Oak Chair" })], [{ code: "S01", onHand: "1" }], { leadTime: "7 Days", today: TODAY });
    expect([...p.changes, ...p.unchanged][0]).toMatchObject({ qty: 0, status: OUT, delivery: null });
  });
  it("keeps an order-ahead variant at quantity 5 while it is out of stock, due before its cut-off, and still writes the real status and date", () => {
    const ahead = item({ override: "IN STOCK", overrideCutoff: "2027-03-01", current: { qty: 5, status: OUT, dueDate: "2027-02-01", delivery: "" } });
    const p = planStock([ahead], [{ code: "S01", onHand: "0", nextDate: "15/02/2027" }], { today: TODAY });
    const a = [...p.changes, ...p.unchanged][0];
    expect(a).toMatchObject({ ahead: true, qty: 5, status: OUT, dueDate: "2027-02-15" });
    expect(a.write).toEqual({ dueDate: "2027-02-15" });
    expect(p.counts.orderAheadKept).toBe(1);
  });
  it("clears the override when the variant is back in stock, has no date, the date passed, or it is due after the cut-off", () => {
    const base = { override: "IN STOCK", overrideCutoff: "2027-03-01", productOverride: "IN STOCK", current: { qty: 5, status: OUT, dueDate: "2027-02-01", delivery: "" } };
    const run = (row) => planStock([item(base)], [{ code: "S01", ...row }], { leadTime: "7 Days", today: TODAY });
    const back = run({ onHand: "9" });
    expect(back.changes[0].write).toMatchObject({ clearOverride: true, qty: 9, status: IN });
    expect(back.clearProducts).toEqual(["p1"]);
    expect(run({ onHand: "0" }).changes[0].write).toMatchObject({ clearOverride: true, qty: 0 });
    expect(run({ onHand: "0", nextDate: "01/01/2027" }).changes[0].write.clearOverride).toBe(true);
    expect(run({ onHand: "0", nextDate: "01/06/2027" }).changes[0].write.clearOverride).toBe(true);
    expect(run({ onHand: "0", nextDate: "15/02/2027" }).clearProducts).toEqual([]);
    expect(back.counts.orderAheadEnded).toBe(1);
  });
  it("lists variants the supplier does not have and supplier rows no variant has", () => {
    const p = planStock([item(), item({ variantId: "v2", codes: { variantCode: "S99", productCode: "S99", sku: "UD-2" } })], [{ code: "S01", onHand: "3" }, { code: "NEW1", onHand: "3" }], { today: TODAY });
    expect(p.notInList.map((i) => i.variantId)).toEqual(["v2"]);
    expect(p.notInShopify.map((r) => r.code)).toEqual(["NEW1"]);
    expect(p.products).toHaveLength(0); // p1 has a variant that was not matched, so the product is not summed up
  });
  it("picks the code that lines up with the list", () => {
    const items = [item({ codes: { variantCode: "", productCode: "", sku: "ABC-1" } })];
    expect(detectMatchKey(items, [{ code: "abc1" }])).toBe("sku");
    expect(detectMatchKey([item()], [{ code: "S01" }])).toBe("variantCode");
  });
});

describe("readListRows", () => {
  it("reads the standard file by its headings and counts rows with no code", () => {
    const out = readListRows([
      { "Product code": "S01", "on hand": "4", "Next Available Date": "", inOutStock: "" },
      { "Product code": "", "on hand": "1" },
      { Code: "S02", Qty: "0", "Next Available": "01/03/2027" },
    ]);
    expect(out.skipped).toBe(1);
    expect(out.rows).toEqual([{ code: "S01", onHand: "4", nextDate: "", status: "" }, { code: "S02", onHand: "0", nextDate: "01/03/2027", status: "" }]);
  });
});
