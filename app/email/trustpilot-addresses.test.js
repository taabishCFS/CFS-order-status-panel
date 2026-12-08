import { describe, expect, it, vi } from "vitest";
import { listTrustpilotAddresses, readTrustpilotAddress, setTrustpilotAddress } from "./trustpilot-addresses.server.js";

vi.mock("./seed/index.server", () => ({ ensureSeeded: async () => {} }));

describe("Trustpilot addresses", () => {
  it("lists the brands in the usual order with an empty address until set", async () => {
    const db = { emailSite: { findMany: async () => [{ code: "UD", name: "Urbandeco", trustpilotInviteEmail: null }, { code: "CFS", name: "Choice", trustpilotInviteEmail: "a@x.com" }, { code: "TFS", name: "Furnshop", trustpilotInviteEmail: null }] } };
    expect(await listTrustpilotAddresses(db, "s")).toEqual([
      { code: "CFS", name: "Choice", address: "a@x.com" },
      { code: "TFS", name: "Furnshop", address: "" },
      { code: "UD", name: "Urbandeco", address: "" },
    ]);
  });

  it("reads a brand and an address, and lets an empty address clear it", () => {
    expect(readTrustpilotAddress({ code: "CFS", address: " tp@invite.trustpilot.com " }).value).toEqual({ code: "CFS", address: "tp@invite.trustpilot.com" });
    expect(readTrustpilotAddress({ code: "CFS", address: "" }).value).toEqual({ code: "CFS", address: "" });
    expect(readTrustpilotAddress({ code: "CFS", address: "not an email" }).error).toBe("bad_request");
    expect(readTrustpilotAddress({ code: "CFS", address: "a@b.com, c@d.com" }).error).toBe("bad_request");
    expect(readTrustpilotAddress({ address: "a@b.com" }).error).toBe("bad_request");
    expect(readTrustpilotAddress({ code: "CFS" }).error).toBe("bad_request");
  });

  it("saves the address, stores an empty one as null, and refuses an unknown brand", async () => {
    const updateMany = vi.fn(async ({ where }) => ({ count: where.code === "CFS" ? 1 : 0 }));
    const db = { emailSite: { updateMany } };
    expect(await setTrustpilotAddress(db, "s", { code: "CFS", address: "a@b.com" })).toEqual({ ok: true, address: "a@b.com" });
    expect(updateMany).toHaveBeenLastCalledWith({ where: { shop: "s", code: "CFS" }, data: { trustpilotInviteEmail: "a@b.com" } });
    await setTrustpilotAddress(db, "s", { code: "CFS", address: "" });
    expect(updateMany).toHaveBeenLastCalledWith({ where: { shop: "s", code: "CFS" }, data: { trustpilotInviteEmail: null } });
    expect((await setTrustpilotAddress(db, "s", { code: "NOPE", address: "a@b.com" })).ok).toBe(false);
  });
});
