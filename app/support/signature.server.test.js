import { describe, expect, it } from "vitest";
import { SIGNATURE_STARTING, loadSignature, readSignature, saveSignature } from "./signature.server.js";

const fakeDb = () => {
  const rows = [];
  return { rows, shopSetting: {
    findFirst: async ({ where }) => rows.find((r) => r.shop === where.shop) ?? null,
    upsert: async ({ where, create, update }) => { const r = rows.find((x) => x.shop === where.shop); if (r) Object.assign(r, update); else rows.push({ ...create }); },
  } };
};

describe("signature details", () => {
  it("starts with the starting values and fills any gap with them", () => {
    expect(readSignature(null)).toEqual(SIGNATURE_STARTING);
    expect(readSignature({ phone: "0999" }).phone).toBe("0999");
    expect(readSignature({ phone: "  " }).phone).toBe(SIGNATURE_STARTING.phone);
  });
  it("saves the details and reads them back, keeping only pictures with an https link", async () => {
    const db = fakeDb();
    const res = await saveSignature(db, "s", { company: "Acme", social: [{ src: "https://cdn.test/a.png", width: "24", height: 24 }, { src: "" }], badges: [] }, { id: "1", name: "Sam" });
    expect(res).toEqual({ ok: true });
    const got = await loadSignature(db, "s");
    expect(got.company).toBe("Acme");
    expect(got.social).toEqual([{ src: "https://cdn.test/a.png", href: "", alt: "", width: 24, height: 24 }]);
    expect((await saveSignature(db, "s", { social: [{ src: "http://insecure.test/a.png" }] })).error).toBe("bad_picture");
  });
});
