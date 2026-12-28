import { describe, expect, it } from "vitest";
import { COMPANY } from "./documents.js";
import { loadCompany, readCompany, readCompanyBody, saveCompany } from "./company.server.js";

describe("company details", () => {
  it("starts with the starting values and fills any gap with them", () => {
    expect(readCompany(null)).toEqual(COMPANY);
    expect(readCompany({ vatNo: "GB1" }).vatNo).toBe("GB1");
    expect(readCompany({ vatNo: "  " }).vatNo).toBe(COMPANY.vatNo);
  });
  it("needs every field filled in when saving", () => {
    expect(readCompanyBody({ legalName: "A Ltd", address: "1 St", companyNo: "1", vatNo: "GB1" }).value).toEqual({ legalName: "A Ltd", address: "1 St", companyNo: "1", vatNo: "GB1" });
    expect(readCompanyBody({ legalName: "A Ltd", address: "", companyNo: "1", vatNo: "GB1" }).error).toBe("bad_request");
  });
  it("saves and reads back", async () => {
    const rows = [];
    const db = { shopSetting: { findFirst: async () => rows[0] ?? null, upsert: async ({ create, update }) => { if (rows[0]) Object.assign(rows[0], update); else rows.push({ ...create }); } } };
    await saveCompany(db, "s", { legalName: "A Ltd", address: "1 St", companyNo: "1", vatNo: "GB1" }, { id: "1", name: "Sam" });
    expect((await loadCompany(db, "s")).legalName).toBe("A Ltd");
  });
});
