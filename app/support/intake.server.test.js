import { beforeEach, describe, expect, it } from "vitest";
import { fakeSupportDb } from "./fake-db.js";
import { intakeForm, tokenOk } from "./intake.server.js";
import { ensureDefaults } from "./tickets.server.js";

const SHOP = "hub.myshopify.com";
let db;
beforeEach(async () => {
  db = fakeSupportDb({ orders: [{ orderId: "gid://shopify/Order/2", shop: SHOP, name: "UD3304", site: "UD", email: "a@b.com", createdAt: new Date() }], staff: [] });
  await ensureDefaults(db, SHOP);
});

describe("website form entry", () => {
  it("checks the shared secret and refuses when none is set", () => {
    expect(tokenOk("abc", "abc")).toBe(true);
    expect(tokenOk("abd", "abc")).toBe(false);
    expect(tokenOk("abcd", "abc")).toBe(false);
    expect(tokenOk("", "")).toBe(false);
    expect(tokenOk("x", undefined)).toBe(false);
  });

  it("turns a form into a ticket in the chosen mailbox, with the order and phone in the text, linked to the order", async () => {
    const r = await intakeForm(db, SHOP, { email: "Sam@X.com", name: "Sam", subject: "Return", message: "I want to return it", orderNumber: "UD3304", phone: "0700", mailbox: "hello@cfsonline.co.uk" });
    expect(r).toMatchObject({ ok: true, created: true });
    expect(db.supportTicket.rows[0]).toMatchObject({ customerEmail: "sam@x.com", subject: "Return", queue: "sales", department: "Returns" });
    expect(db.supportMessage.rows[0].bodyText).toContain("Order number: UD3304");
    expect(db.supportMessage.rows[0].bodyText).toContain("Sent from the website form.");
    expect(db.supportTicketOrder.rows.map((o) => o.orderName)).toEqual(["UD3304"]);
  });

  it("goes to customer service by default and ignores a repeat of the same submission", async () => {
    const a = await intakeForm(db, SHOP, { email: "sam@x.com", message: "hello", submissionId: "f1" });
    const b = await intakeForm(db, SHOP, { email: "sam@x.com", message: "hello", submissionId: "f1" });
    expect(a.created).toBe(true);
    expect(b).toMatchObject({ duplicate: true });
    expect(db.supportTicket.rows).toHaveLength(1);
    expect(db.supportTicket.rows[0].subject).toBe("Website enquiry");
  });

  it("refuses a bad address, an empty message and an unknown mailbox", async () => {
    expect(await intakeForm(db, SHOP, { email: "nope", message: "x" })).toEqual({ ok: false, error: "bad_email" });
    expect(await intakeForm(db, SHOP, { email: "a@b.co", message: "  " })).toEqual({ ok: false, error: "bad_request" });
    expect(await intakeForm(db, SHOP, { email: "a@b.co", message: "x", mailbox: "who@cfsonline.co.uk" })).toEqual({ ok: false, error: "no_mailbox" });
  });
});
