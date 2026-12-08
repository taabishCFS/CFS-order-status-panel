import { describe, expect, it, vi } from "vitest";
import { getNotifyEmails, parseEmailList, setNotifyEmails } from "./notify-emails.server.js";

describe("notify emails", () => {
  it("reads a comma separated list, trimmed and without repeats", () => {
    expect(parseEmailList(" A@x.com, b@x.com;a@x.com\n c@x.com ").list).toEqual(["a@x.com", "b@x.com", "c@x.com"]);
    expect(parseEmailList("").list).toEqual([]);
    expect(parseEmailList(null).list).toEqual([]);
  });
  it("refuses a bad address or too many", () => {
    expect(parseEmailList("a@x.com, nope").error).toBe("bad_request");
    expect(parseEmailList(Array.from({ length: 11 }, (_, i) => `u${i}@x.com`).join(",")).error).toBe("bad_request");
  });
  it("gives empty lists when nothing is saved", async () => {
    expect(await getNotifyEmails({ shopSetting: { findUnique: async () => null } }, "s")).toEqual({ containerAlertTo: [], balanceCopyTo: [], supplierTestTo: [] });
  });
  it("reads what is saved", async () => {
    const db = { shopSetting: { findUnique: async () => ({ containerAlertTo: "a@x.com, b@x.com", balanceCopyTo: "c@x.com", supplierTestTo: "t@x.com" }) } };
    expect(await getNotifyEmails(db, "s")).toEqual({ containerAlertTo: ["a@x.com", "b@x.com"], balanceCopyTo: ["c@x.com"], supplierTestTo: ["t@x.com"] });
  });
  it("saves one list, stores an empty one as null, and refuses an unknown setting", async () => {
    const upsert = vi.fn(async () => ({}));
    const db = { shopSetting: { upsert } };
    expect(await setNotifyEmails(db, "s", "balanceCopyTo", "A@x.com", { id: "u", name: "Sam" })).toEqual({ ok: true, list: ["a@x.com"] });
    expect(upsert).toHaveBeenLastCalledWith({ where: { shop: "s" }, create: { shop: "s", balanceCopyTo: "a@x.com", updatedById: "u", updatedByName: "Sam" }, update: { balanceCopyTo: "a@x.com", updatedById: "u", updatedByName: "Sam" } });
    await setNotifyEmails(db, "s", "containerAlertTo", "", null);
    expect(upsert.mock.calls.at(-1)[0].update.containerAlertTo).toBeNull();
    expect((await setNotifyEmails(db, "s", "dollarRate", "a@x.com", null)).ok).toBe(false);
    expect((await setNotifyEmails(db, "s", "balanceCopyTo", "bad", null)).ok).toBe(false);
  });
});
