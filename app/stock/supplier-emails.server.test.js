import { describe, expect, it } from "vitest";
import { emailSettings, queueMissingExtra, runSupplierEmails, saveEmailSettings } from "./supplier-emails.server.js";

const SHOP = "hub.myshopify.com";
const CONFIG = { enabled: true, provider: "gmail", fromAddress: "" };
const NOW = new Date("2027-01-10T09:00:00Z");

function db({ set = {}, suppliers = [], logs = [] } = {}) {
  const settings = { shop: SHOP, supplierEmailsOn: true, supplierEmailFlagDays: 30, supplierEmailAdminTo: "boss@cfs.test", supplierEmailTexts: null, supplierTestTo: null, companyDetails: null, supplierReminderMonths: 4, ...set };
  const outbox = [];
  const logRows = logs.map((l, i) => ({ id: `l${i}`, shop: SHOP, flaggedAt: null, adminEmailedAt: null, ...l }));
  return {
    outbox, logRows, settings,
    shopSetting: {
      findFirst: async () => settings, findUnique: async () => settings,
      upsert: async ({ update }) => Object.assign(settings, update),
    },
    supplierMaster: { findMany: async () => suppliers },
    supplierEmailLog: {
      findMany: async ({ where = {}, take } = {}) => logRows.filter((r) => (!where.kind?.in || where.kind.in.includes(r.kind)) && (where.flaggedAt !== null || !r.flaggedAt)).slice(0, take ?? 999).reverse(),
      create: async ({ data }) => { const r = { id: `n${logRows.length}`, flaggedAt: null, adminEmailedAt: null, ...data }; logRows.push(r); return r; },
      update: async ({ where, data }) => Object.assign(logRows.find((r) => r.id === where.id), data),
      updateMany: async ({ where, data }) => logRows.filter((r) => where.id.in.includes(r.id)).forEach((r) => Object.assign(r, data)),
    },
    emailOutbox: {
      create: async ({ data }) => {
        if (outbox.some((o) => o.dedupeKey === data.dedupeKey)) { const e = new Error("dup"); e.code = "P2002"; throw e; }
        outbox.push(data); return data;
      },
      findMany: async ({ where }) => outbox.filter((o) => where.dedupeKey.in.includes(o.dedupeKey)),
    },
  };
}
const sup = (o) => ({ id: "s1", shop: SHOP, active: true, name: "Kaydian", supplierEmail: "sales@k.test", priceDate: "2026-08-01", dataDate: "2026-12-20", ...o });

describe("supplier emails", () => {
  it("does nothing while the switch is off", async () => {
    const d = db({ set: { supplierEmailsOn: false }, suppliers: [sup()] });
    expect(await runSupplierEmails(d, SHOP, { config: CONFIG, now: NOW })).toEqual({ ok: true, off: true, reminders: 0, flagged: 0 });
    expect(d.outbox).toHaveLength(0);
  });
  it("sends the price reminder once, with the wording filled in, and records it", async () => {
    const d = db({ suppliers: [sup()] });
    const r = await runSupplierEmails(d, SHOP, { config: CONFIG, now: NOW });
    expect(r).toMatchObject({ ok: true, reminders: 1, flagged: 0 });
    expect(d.outbox[0]).toMatchObject({ recipient: "sales@k.test", kind: "supplier_email", subject: "Please send your latest price list - Kaydian" });
    expect(d.outbox[0].html).toContain("dated 2026-08-01");
    expect(d.logRows).toHaveLength(1);
    expect((await runSupplierEmails(d, SHOP, { config: CONFIG, now: NOW })).reminders).toBe(0); // the same run again sends nothing
    expect(d.outbox).toHaveLength(1);
  });
  it("sends to the supplier test address while one is saved", async () => {
    const d = db({ suppliers: [sup()] });
    d.settings.supplierTestTo = "me@cfs.test";
    await runSupplierEmails(d, SHOP, { config: CONFIG, now: NOW });
    expect(d.outbox.map((o) => o.recipient)).toEqual(["me@cfs.test"]);
  });
  it("flags a reminder nobody answered and emails the admins once", async () => {
    const d = db({ suppliers: [sup()], logs: [{ supplierId: "s1", supplierName: "Kaydian", kind: "price", dueKey: "2026-12-01", recipient: "sales@k.test", sentAt: new Date("2026-12-05T00:00:00Z") }] });
    const r = await runSupplierEmails(d, SHOP, { config: CONFIG, now: NOW });
    expect(r.flagged).toBe(1);
    expect(d.logRows[0].flaggedAt).toEqual(NOW);
    const admin = d.outbox.find((o) => o.recipient === "boss@cfs.test");
    expect(admin.subject).toBe("Suppliers not answering (1)");
    expect(admin.html).toContain("Kaydian");
    expect((await runSupplierEmails(d, SHOP, { config: CONFIG, now: NOW })).flagged).toBe(0);
  });
  it("saves the switch, the wait, the admin addresses and wording; refuses bad input", async () => {
    const d = db({ set: { supplierEmailsOn: false } });
    expect(await saveEmailSettings(d, SHOP, { on: true, flagDays: "14", adminTo: "a@x.test; b@x.test", texts: { reminderSubject: "Hi {supplier}" } }, { id: "1", name: "Sam" })).toEqual({ ok: true });
    const s = await emailSettings(d, SHOP);
    expect(s).toMatchObject({ on: true, flagDays: 14, adminTo: ["a@x.test", "b@x.test"], recent: [] });
    expect(s.texts.reminderSubject).toBe("Hi {supplier}");
    expect(s.texts.missingSubject).toContain("{supplier}");
    expect((await saveEmailSettings(d, SHOP, { flagDays: 0 }, null)).error).toBe("bad_request");
    expect((await saveEmailSettings(d, SHOP, { adminTo: "not an email" }, null)).error).toBe("bad_request");
    await saveEmailSettings(d, SHOP, { texts: { reminderSubject: "" } }, null); // empty = back to the draft
    expect((await emailSettings(d, SHOP)).texts.reminderSubject).toContain("Please send");
  });
});

describe("missing/extra products email", () => {
  const lists = { notInList: [{ code: "A1", title: "Chair" }], notInShopify: [{ code: "Z9" }] };
  it("is sent to the supplier with the list, once a day", async () => {
    const d = db();
    expect(await queueMissingExtra(d, SHOP, sup(), lists, { config: CONFIG, now: NOW })).toEqual({ ok: true, queued: true });
    expect(d.outbox[0].html).toContain("A1 Chair");
    expect(d.outbox[0].subject).toBe("Products to check on your stock list - Kaydian");
    expect((await queueMissingExtra(d, SHOP, sup(), lists, { config: CONFIG, now: NOW })).queued).toBe(false);
    expect(d.outbox).toHaveLength(1);
  });
  it("is skipped when the switch is off or there is nothing to say", async () => {
    expect((await queueMissingExtra(db({ set: { supplierEmailsOn: false } }), SHOP, sup(), lists, { config: CONFIG, now: NOW })).skipped).toBe(true);
    expect((await queueMissingExtra(db(), SHOP, sup(), { notInList: [], notInShopify: [] }, { config: CONFIG, now: NOW })).skipped).toBe(true);
  });
});
