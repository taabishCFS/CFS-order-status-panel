import { beforeEach, describe, expect, it } from "vitest";
import { callerOf, clearLimits, hit, refuseIfLimited } from "./rate-limit.server.js";

beforeEach(() => clearLimits());
const req = (ip) => new Request("https://x.test/a", { headers: ip ? { "x-forwarded-for": `${ip}, 10.0.0.1` } : {} });

describe("rate limit", () => {
  it("allows up to the limit in a window, then says when to retry", () => {
    const o = { limit: 3, windowMs: 1000 };
    expect([1, 2, 3].map(() => hit("k", o, 100).ok)).toEqual([true, true, true]);
    expect(hit("k", o, 200)).toEqual({ ok: false, retryAfter: 1 });
  });
  it("starts a fresh window afterwards and counts keys separately", () => {
    const o = { limit: 1, windowMs: 1000 };
    hit("a", o, 0);
    expect(hit("a", o, 10).ok).toBe(false);
    expect(hit("b", o, 10).ok).toBe(true);
    expect(hit("a", o, 1001).ok).toBe(true);
  });
  it("returns a 429 Response with Retry-After, per caller address", async () => {
    expect(refuseIfLimited(req("1.1.1.1"), "t", { limit: 1 })).toBeNull();
    const r = refuseIfLimited(req("1.1.1.1"), "t", { limit: 1 });
    expect(r.status).toBe(429);
    expect(r.headers.get("retry-after")).toMatch(/^\d+$/);
    expect(refuseIfLimited(req("2.2.2.2"), "t", { limit: 1 })).toBeNull();
    expect(refuseIfLimited(req("1.1.1.1"), "other", { limit: 1 })).toBeNull();
  });
  it("reads the first forwarded address, or 'unknown'", () => {
    expect(callerOf(req("9.9.9.9"))).toBe("9.9.9.9");
    expect(callerOf(req())).toBe("unknown");
  });
});
