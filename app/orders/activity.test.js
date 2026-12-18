import { describe, expect, it } from "vitest";
import { listActivity } from "./activity.server.js";

describe("listActivity", () => {
  it("merges emails, notes and the review request newest first", async () => {
    const db = {
      emailOutbox: { findMany: async () => [{ id: "1", subject: "Hi", recipient: "a@b", status: "sent", error: null, mode: "live", actorName: "Sam", createdAt: new Date("2026-12-02T10:00:00Z") }, { id: "2", subject: "Yo", recipient: null, status: "skipped", error: "no_recipient", mode: null, actorName: null, createdAt: new Date("2026-12-01T10:00:00Z") }] },
      orderNote: { findMany: async () => [{ id: 5, text: "x".repeat(200), authorName: "Ann", createdAt: new Date("2026-12-03T10:00:00Z"), files: [{ id: 1 }, { id: 2 }] }] },
      supportTicketOrder: { findMany: async () => [{ ticketId: "t1" }] },
      supportTicket: { findMany: async () => [{ id: "t1", number: 7, subject: "Where is my table" }] },
      supportEvent: { findMany: async ({ where }) => (where.shop === "hub" ? [{ id: "e1", ticketId: "t1", at: new Date("2026-12-05T10:00:00Z"), actorName: "Ann", kind: "assigned", detail: "Bob" }] : []) },
      orderReview: { findUnique: async () => ({ eligible: true, requestSent: true, sentAt: new Date("2026-12-04T10:00:00Z"), updatedAt: new Date(), updatedByName: "Sam" }) },
    };
    const events = await listActivity(db, "s", "o", "hub");
    expect(events.map((e) => e.id)).toEqual(["ticket-e1", "review", "note-5", "email-1", "email-2"]);
    expect(events[0]).toMatchObject({ type: "Support ticket", by: "Ann", text: 'Ticket #7 "Where is my table": owner is now Bob' });
    expect(events[3-1].text).toMatch(/….*2 files$/);
    expect(events[3].text).toBe('Email "Hi" sent to a@b');
    expect(events[4]).toMatchObject({ by: "System" });
    expect(events[4].text).toMatch(/not sent/);
  });
});
