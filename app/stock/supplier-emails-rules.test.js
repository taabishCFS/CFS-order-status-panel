import { describe, expect, it } from "vitest";
import { DEFAULT_TEXTS, fill, listHtml, readTexts, reminderDue, textsOf, unanswered } from "./supplier-emails-rules.js";

const sup = (o) => ({ id: "s1", active: true, name: "Kaydian", supplierEmail: "a@k.test", priceDate: "2026-08-01", dataDate: "2026-12-20", ...o });
const TODAY = "2027-01-10";

describe("reminder due", () => {
  it("is due once the date plus the months has passed, and not before", () => {
    expect(reminderDue(sup(), "price", 4, TODAY, [])).toEqual({ kind: "price", due: "2026-12-01", date: "2026-08-01" });
    expect(reminderDue(sup(), "data", 4, TODAY, [])).toBeNull();
  });
  it("is sent once per due date, and again when a new date makes a new due date", () => {
    const sent = [{ supplierId: "s1", kind: "price", dueKey: "2026-12-01" }];
    expect(reminderDue(sup(), "price", 4, TODAY, sent)).toBeNull();
    expect(reminderDue(sup({ priceDate: "2026-09-01" }), "price", 4, TODAY, sent)).toEqual({ kind: "price", due: "2027-01-01", date: "2026-09-01" });
  });
  it("skips suppliers without an email, inactive ones and ones with no date", () => {
    expect(reminderDue(sup({ supplierEmail: " " }), "price", 4, TODAY, [])).toBeNull();
    expect(reminderDue(sup({ active: false }), "price", 4, TODAY, [])).toBeNull();
    expect(reminderDue(sup({ priceDate: "" }), "price", 4, TODAY, [])).toBeNull();
  });
});

describe("unanswered reminders", () => {
  const log = (o) => ({ id: "l1", supplierId: "s1", kind: "price", dueKey: "2026-12-01", sentAt: new Date("2026-12-05T00:00:00Z"), flaggedAt: null, ...o });
  const NOW = new Date("2027-01-10T00:00:00Z");
  it("flags a reminder older than the wait whose date was never changed", () => {
    expect(unanswered([log()], [sup()], 4, 30, NOW)).toHaveLength(1);
    expect(unanswered([log()], [sup()], 4, 60, NOW)).toHaveLength(0);
  });
  it("treats a new date as an answer, and ignores already flagged and missing/extra rows", () => {
    expect(unanswered([log()], [sup({ priceDate: "2026-12-20" })], 4, 30, NOW)).toHaveLength(0);
    expect(unanswered([log({ flaggedAt: NOW })], [sup()], 4, 30, NOW)).toHaveLength(0);
    expect(unanswered([log({ kind: "missing_extra" })], [sup()], 4, 30, NOW)).toHaveLength(0);
    expect(unanswered([log({ supplierId: "gone" })], [sup()], 4, 30, NOW)).toHaveLength(0);
  });
});

describe("wording", () => {
  it("fills slots and escapes what it puts into HTML, leaving a raw slot alone", () => {
    expect(fill("Hi {supplier}, {what}", { supplier: "A&B", what: "price list" })).toBe("Hi A&B, price list");
    expect(fill("Hi {supplier}\n\nBye {x}", { supplier: "<b>A</b>" }, { html: true })).toBe("<p>Hi &lt;b&gt;A&lt;/b&gt;</p><p>Bye {x}</p>");
    expect(fill("{list}", { list: "<ul></ul>" }, { html: true, rawKeys: ["list"] })).toBe("<p><ul></ul></p>");
  });
  it("uses the draft for anything not saved, and an empty text goes back to the draft", () => {
    expect(textsOf({ reminderSubject: "Mine" })).toEqual({ ...DEFAULT_TEXTS, reminderSubject: "Mine" });
    expect(textsOf({ reminderSubject: "  " }).reminderSubject).toBe(DEFAULT_TEXTS.reminderSubject);
    expect(readTexts({ reminderBody: "x".repeat(4001) }).error).toBe("bad_request");
    expect(readTexts({ reminderBody: " Hello\r\nthere " })).toEqual({ texts: { reminderBody: "Hello\nthere" } });
  });
  it("lists the missing and extra products, escaped and capped", () => {
    const html = listHtml({ notInList: [{ code: "A1", title: "Chair <x>" }], notInShopify: [{ code: "Z9" }] });
    expect(html).toContain("Products we sell that are not on your list (1)");
    expect(html).toContain("A1 Chair &lt;x&gt;");
    expect(html).toContain("<li>Z9</li>");
    expect(listHtml({})).toBe("");
    expect(listHtml({ notInShopify: Array.from({ length: 105 }, (_, i) => ({ code: `C${i}` })) })).toContain("and 5 more");
  });
});
