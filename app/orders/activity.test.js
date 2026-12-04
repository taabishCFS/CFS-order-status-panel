import { describe, expect, it } from "vitest";
import { listActivity } from "./activity.server.js";

describe("listActivity", () => {
  it("merges emails, notes and the review request newest first", async () => {
    const db = {
      emailOutbox: { findMany: async () => [{ id: "1", subject: "Hi", recipient: "a@b", status: "sent", error: null, mode: "live", actorName: "Sam", createdAt: new Date("2026-12-02T10:00:00Z") }, { id: "2", subject: "Yo", recipient: null, status: "skipped", error: "no_recipient", mode: null, actorName: null, createdAt: new Date("2026-12-01T10:00:00Z") }] },
      orderNote: { findMany: async () => [{ id: 5, text: "x".repeat(200), authorName: "Ann", createdAt: new Date("2026-12-03T10:00:00Z"), files: [{ id: 1 }, { id: 2 }] }] },
      orderReview: { findUnique: async () => ({ eligible: true, requestSent: true, sentAt: new Date("2026-12-04T10:00:00Z"), updatedAt: new Date(), updatedByName: "Sam" }) },
    };
    const events = await listActivity(db, "s", "o");
    expect(events.map((e) => e.id)).toEqual(["review", "note-5", "email-1", "email-2"]);
    expect(events[1].text).toMatch(/….*2 files$/);
    expect(events[2].text).toBe('Email "Hi" sent to a@b');
    expect(events[3]).toMatchObject({ by: "System" });
    expect(events[3].text).toMatch(/not sent/);
  });
});
