import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetWarmup, warmConfigurator } from "./warmup.server.js";

const ENV = { CONFIGURATOR_URL: "https://conf.example.com/", CONFIGURATOR_WARMUP: "1" };
beforeEach(resetWarmup);

describe("warmConfigurator", () => {
  it("sends one quiet request, then waits 5 minutes before the next", async () => {
    const fetchImpl = vi.fn(async () => new Response("ok"));
    expect(warmConfigurator({ env: ENV, fetchImpl, now: 1_000_000 })).toBe(true);
    expect(warmConfigurator({ env: ENV, fetchImpl, now: 1_000_000 + 60_000 })).toBe(false);
    expect(warmConfigurator({ env: ENV, fetchImpl, now: 1_000_000 + 5 * 60_000 })).toBe(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(fetchImpl).toHaveBeenCalledWith("https://conf.example.com/healthz", expect.objectContaining({ method: "GET" }));
  });
  it("does nothing unless switched on and the configurator address is set", () => {
    const fetchImpl = vi.fn();
    expect(warmConfigurator({ env: { CONFIGURATOR_URL: "https://c.example.com" }, fetchImpl })).toBe(false);
    expect(warmConfigurator({ env: { CONFIGURATOR_WARMUP: "1" }, fetchImpl })).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("never throws when the configurator does not answer", async () => {
    const fetchImpl = vi.fn(async () => { throw new Error("down"); });
    expect(() => warmConfigurator({ env: ENV, fetchImpl })).not.toThrow();
    await new Promise((r) => setTimeout(r, 5));
  });
});
