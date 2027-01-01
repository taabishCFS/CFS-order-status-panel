import { beforeEach, describe, expect, it } from "vitest";
import { backfillStatus, clearBackfillJobs, startBackfillJob } from "./backfill-job.server.js";

beforeEach(() => clearBackfillJobs());

describe("the earlier-mail search as a background job", () => {
  it("has no state before it starts", () => {
    expect(backfillStatus("a")).toBeNull();
  });
  it("runs once per shop at a time and keeps the progress and the result", async () => {
    let release;
    const gate = new Promise((r) => { release = r; });
    const run = async (progress) => { progress({ processed: 2, total: 5 }); await gate; return { ok: true, mailboxes: [] }; };
    expect(startBackfillJob("a", run)).toEqual({ started: true });
    await Promise.resolve();
    expect(backfillStatus("a")).toMatchObject({ running: true, processed: 2, total: 5, result: null });
    expect(startBackfillJob("a", run)).toEqual({ running: true }); // not twice
    expect(startBackfillJob("b", async () => ({ ok: true })).started).toBe(true); // another shop is independent
    release();
    await gate;
    await new Promise((r) => setTimeout(r, 0));
    expect(backfillStatus("a")).toMatchObject({ running: false, result: { ok: true, mailboxes: [] }, error: null });
    expect(backfillStatus("a").finishedAt).not.toBeNull();
  });
  it("records a failure instead of throwing", async () => {
    const out = await startBackfillJob("a", async () => { throw new Error("Gmail answered 403"); }, { wait: true });
    expect(out.job).toMatchObject({ running: false, error: "Gmail answered 403", result: null });
  });
  it("lets a stuck job be replaced after twenty minutes", () => {
    startBackfillJob("a", () => new Promise(() => {}), { now: 1000 });
    expect(startBackfillJob("a", async () => ({}), { now: 1000 + 5 * 60000 })).toEqual({ running: true });
    expect(backfillStatus("a", 1000 + 21 * 60000)).toMatchObject({ running: false, error: expect.stringMatching(/too long/) });
    expect(startBackfillJob("a", async () => ({}), { now: 1000 + 21 * 60000 }).started).toBe(true);
  });
});
