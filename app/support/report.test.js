import { describe, expect, it } from "vitest";
import { fakeSupportDb } from "./fake-db.js";
import { parseReportParams, supportReport } from "./report.server.js";
import { buildReport, durationText, firstByTicket, hoursBetween } from "./report-rules.js";

const T = (id, over = {}) => ({ id, department: "Delivery", ownerId: "s1", ownerName: "Ann", queue: "support", status: "new", firstMessageAt: new Date("2026-12-10T09:00:00Z"), resolvedAt: null, ...over });

describe("report figures", () => {
  it("writes durations in the right unit", () => {
    expect(durationText(null)).toBe("-");
    expect(durationText(0.25)).toBe("15 min");
    expect(durationText(3.456)).toBe("3.5 h");
    expect(durationText(72)).toBe("3 days");
    expect(hoursBetween("2026-12-10T09:00:00Z", "2026-12-10T11:30:00Z")).toBe(2.5);
    expect(hoursBetween("2026-12-10T09:00:00Z", "2026-12-09T09:00:00Z")).toBeNull();
    expect(hoursBetween(null, "2026-12-09T09:00:00Z")).toBeNull();
  });

  it("groups by department and person, counts what is to do and resolved, and averages the times", () => {
    const tickets = [
      T("1"), T("2", { status: "resolved", resolvedAt: new Date("2026-12-10T21:00:00Z") }),
      T("3", { department: "Refund", ownerId: "s2", ownerName: "Bob", status: "open" }), T("4", { department: null, ownerId: null, ownerName: null, status: "closed", resolvedAt: new Date("2026-12-11T09:00:00Z"), firstMessageAt: new Date("2026-12-11T00:00:00Z") }),
    ];
    const action = new Map([["1", new Date("2026-12-10T10:00:00Z")], ["2", new Date("2026-12-10T11:00:00Z")]]);
    const reply = new Map([["2", new Date("2026-12-10T13:00:00Z")]]);
    const r = buildReport(tickets, reply, action);
    expect(r.summary).toMatchObject({ created: 4, toDo: 2, resolved: 2, avgFirstActionHours: 1.5, avgFirstReplyHours: 4, avgResolutionHours: 10.5 });
    expect(r.byDepartment.map((d) => [d.name, d.created])).toEqual([["Delivery", 2], ["Refund", 1], ["Unsorted", 1]]);
    expect(r.byPerson.map((d) => [d.name, d.created, d.toDo])).toEqual([["Ann", 2, 1], ["Bob", 1, 1], ["Nobody", 1, 0]]);
    expect(r.byDay).toEqual([{ day: "2026-12-10", created: 3 }, { day: "2026-12-11", created: 1 }]);
  });

  it("has no averages for nothing, and picks the earliest date per ticket", () => {
    expect(buildReport([]).summary).toEqual({ created: 0, toDo: 0, resolved: 0, avgFirstActionHours: null, avgFirstReplyHours: null, avgResolutionHours: null });
    const m = firstByTicket([{ ticketId: "1", at: "2026-12-10T12:00:00Z" }, { ticketId: "1", at: "2026-12-10T10:00:00Z" }]);
    expect(m.get("1").toISOString()).toBe("2026-12-10T10:00:00.000Z");
  });
});

describe("the report from the database", () => {
  it("defaults to the last 30 days and fixes dates the wrong way round", () => {
    const now = new Date("2026-12-18T10:00:00Z");
    expect(parseReportParams(new URLSearchParams(), now)).toEqual({ from: "2026-11-19", to: "2026-12-18", queue: "" });
    expect(parseReportParams(new URLSearchParams("from=2026-12-20&to=2026-12-10&queue=sales"), now)).toEqual({ from: "2026-12-10", to: "2026-12-10", queue: "sales" });
    expect(parseReportParams(new URLSearchParams("from=bad"), now).from).toBe("2026-11-19");
  });

  it("counts the tickets of the chosen days, the first staff action and reply, and what is to do now", async () => {
    const db = fakeSupportDb();
    const mk = (id, over) => db.supportTicket.rows.push({ id, shop: "s", queue: "support", department: "Delivery", ownerId: "s1", ownerName: "Ann", status: "new", firstMessageAt: new Date("2026-12-10T09:00:00Z"), resolvedAt: null, ...over });
    mk("a", {}); mk("b", { status: "resolved", resolvedAt: new Date("2026-12-10T19:00:00Z") }); mk("old", { firstMessageAt: new Date("2026-11-01T09:00:00Z") }); mk("sales", { queue: "sales", department: "Sales" });
    db.supportEvent.rows.push({ shop: "s", ticketId: "a", kind: "assigned", at: new Date("2026-12-10T10:00:00Z"), actorName: "Ann" }, { shop: "s", ticketId: "a", kind: "created", at: new Date("2026-12-10T09:00:00Z"), actorName: "System" });
    db.supportMessage.rows.push({ shop: "s", ticketId: "b", direction: "out", sentAt: new Date("2026-12-10T12:00:00Z") });
    const r = await supportReport(db, "s", { from: "2026-12-01", to: "2026-12-31", queue: "support" });
    expect(r.summary).toMatchObject({ created: 2, toDo: 1, resolved: 1, avgFirstActionHours: 1, avgFirstReplyHours: 3, avgResolutionHours: 10 });
    expect(r.toDoNow).toBe(2);
    expect((await supportReport(db, "s", { from: "2026-12-01", to: "2026-12-31", queue: "" })).summary.created).toBe(3);
  });
});
