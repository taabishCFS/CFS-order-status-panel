import { describe, expect, it } from "vitest";
import { getDollarRate, setDollarRate } from "./shop-settings.server.js";

const fake = (row = null) => {
  const saved = [];
  return { saved, shopSetting: { findUnique: async () => row, upsert: async (a) => { saved.push(a); } } };
};

describe("dollar rate", () => {
  it("starts at 1.3 and returns what was saved", async () => {
    expect(await getDollarRate(fake(), "s")).toBe(1.3);
    expect(await getDollarRate(fake({ dollarRate: 1.27 }), "s")).toBe(1.27);
  });
  it("saves a valid rate with who changed it", async () => {
    const db = fake();
    expect(await setDollarRate(db, "s", " 1.28 ", { id: "1", name: "Sam" })).toEqual({ ok: true, dollarRate: 1.28 });
    expect(db.saved[0]).toMatchObject({ where: { shop: "s" }, update: { dollarRate: 1.28, updatedByName: "Sam" } });
  });
  it("refuses anything that is not a sensible number", async () => {
    for (const bad of ["", "abc", "0", "-1", "11", "1.3.4", "1,3", null]) {
      const db = fake();
      const r = await setDollarRate(db, "s", bad, null);
      expect(r).toMatchObject({ ok: false, error: "bad_request" });
      expect(db.saved).toHaveLength(0);
    }
  });
});
