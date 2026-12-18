import { describe, expect, it } from "vitest";
import { DEFAULT_CONTAINER_BRANDS, containerBrandSet, isContainerBrand } from "./stock-brand.js";

describe("container brands", () => {
  it("Humz and Urban Deco are container brands by default, any case; others use free stock", () => {
    expect(DEFAULT_CONTAINER_BRANDS).toEqual(["humz", "urban deco"]);
    expect(isContainerBrand("HUMZ")).toBe(true);
    expect(isContainerBrand(" Urban Deco ")).toBe(true);
    expect(isContainerBrand("Actona")).toBe(false);
    expect(isContainerBrand(null)).toBe(false);
  });
  it("a saved setting beats the default, both ways", () => {
    const set = containerBrandSet([{ brand: "Actona", source: "container" }, { brand: "Urban Deco", source: "free" }]);
    expect(isContainerBrand("actona", set)).toBe(true);
    expect(isContainerBrand("Urban Deco", set)).toBe(false);
    expect(isContainerBrand("Humz", set)).toBe(true);
  });
});
