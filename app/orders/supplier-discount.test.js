import { describe, expect, it } from "vitest";
import { discountedMinor, hundredthsToText, percentToHundredths } from "./supplier-discount.js";

describe("discountedMinor (the old calcFinalSupplierCost)", () => {
  it("is the cost itself with no discounts, and null when the cost is unknown", () => {
    expect(discountedMinor(10000, {})).toBe(10000);
    expect(discountedMinor(null, { regular: 1000 })).toBeNull();
  });
  it("takes regular, then pre-payment off what is left, then collection off what is left", () => {
    expect(discountedMinor(10000, { regular: 1000 })).toBe(9000);
    expect(discountedMinor(10000, { regular: 1000, prepayment: 500 })).toBe(8550);
    expect(discountedMinor(10000, { regular: 1000, prepayment: 500, collection: 200 })).toBe(8379);
  });
  it("skips a step that is 0, in every combination the old page listed", () => {
    expect(discountedMinor(10000, { collection: 200 })).toBe(9800); // neither regular nor pre-payment
    expect(discountedMinor(10000, { regular: 1000, collection: 200 })).toBe(8820); // regular only
    expect(discountedMinor(10000, { prepayment: 500, collection: 200 })).toBe(9310); // pre-payment only
  });
  it("rounds to the penny", () => {
    expect(discountedMinor(999, { regular: 333 })).toBe(966); // 999 - 33.27
  });
});

describe("percentToHundredths", () => {
  it("reads whole and decimal percentages, with or without %", () => {
    expect(percentToHundredths("5")).toBe(500);
    expect(percentToHundredths("5.5%")).toBe(550);
    expect(percentToHundredths(" 12.25 ")).toBe(1225);
    expect(percentToHundredths("")).toBe(0);
    expect(percentToHundredths(null)).toBe(0);
  });
  it("refuses anything over 50, negative, text or too many decimals", () => {
    for (const bad of ["50.01", "51", "-1", "abc", "1.234", "1,5"]) expect(percentToHundredths(bad)).toBeUndefined();
    expect(percentToHundredths("50")).toBe(5000);
  });
  it("shows 0 as an empty box", () => {
    expect(hundredthsToText(550)).toBe("5.5");
    expect(hundredthsToText(0)).toBe("");
  });
});
