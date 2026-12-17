import { describe, expect, it, vi } from "vitest";
import { listBrandEmails, readBrandEmail, setBrandEmail } from "./brand-emails.server.js";

vi.mock("./seed/index.server", () => ({ ensureSeeded: async () => {} }));

describe("brand emails", () => {
  it("lists the brands in the usual order", async () => {
    const db = { emailSite: { findMany: async () => [{ code: "UD" }, { code: "CFS" }, { code: "TFS" }] } };
    expect((await listBrandEmails(db, "s")).map((r) => r.code)).toEqual(["CFS", "TFS", "UD"]);
  });
  it("reads a brand, a field and a valid address, and refuses an empty or bad one", () => {
    expect(readBrandEmail({ code: "CFS", field: "deliveriesEmail", address: " d@x.com " }).value).toEqual({ code: "CFS", field: "deliveriesEmail", address: "d@x.com" });
    expect(readBrandEmail({ code: "CFS", field: "deliveriesEmail", address: "" }).error).toBe("bad_request");
    expect(readBrandEmail({ code: "CFS", field: "deliveriesEmail", address: "nope" }).error).toBe("bad_request");
    expect(readBrandEmail({ code: "CFS", field: "logoUrl", address: "d@x.com" }).error).toBe("bad_request");
  });
  it("reads the phone, sender names and logo with their own rules", () => {
    expect(readBrandEmail({ code: "UD", field: "phone", address: "0116 296 4432" }).value.address).toBe("0116 296 4432");
    expect(readBrandEmail({ code: "UD", field: "phone", address: "call me" }).error).toBe("bad_request");
    expect(readBrandEmail({ code: "UD", field: "fromName", address: "Customer Service Urban Deco UK" }).value.field).toBe("fromName");
    expect(readBrandEmail({ code: "UD", field: "fromName", address: "A <b@x.com>" }).error).toBe("bad_request");
    expect(readBrandEmail({ code: "UD", field: "deliveriesFromName", address: "" }).error).toBe("bad_request");
    expect(readBrandEmail({ code: "UD", field: "logoUrl", address: "https://cdn.example.com/ud.png" }).value.address).toBe("https://cdn.example.com/ud.png");
    expect(readBrandEmail({ code: "UD", field: "logoUrl", address: "http://x.com/a.png" }).error).toBe("bad_request");
    expect(readBrandEmail({ code: "UD", field: "logoUrl", address: "javascript:alert(1)" }).error).toBe("bad_request");
  });
  it("saves one field and refuses an unknown brand", async () => {
    const updateMany = vi.fn(async ({ where }) => ({ count: where.code === "CFS" ? 1 : 0 }));
    const db = { emailSite: { updateMany } };
    expect(await setBrandEmail(db, "s", { code: "CFS", field: "accountsEmail", address: "a@x.com" })).toEqual({ ok: true, address: "a@x.com" });
    expect(updateMany).toHaveBeenCalledWith({ where: { shop: "s", code: "CFS" }, data: { accountsEmail: "a@x.com" } });
    expect((await setBrandEmail(db, "s", { code: "NOPE", field: "accountsEmail", address: "a@x.com" })).ok).toBe(false);
  });
});
