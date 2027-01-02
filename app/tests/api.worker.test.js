import { beforeEach, describe, expect, it, vi } from "vitest";

const jobs = vi.fn(async () => ({ on: true, jobs: [{ supplierId: "k" }] }));
const convert = vi.fn(async () => ({ jobs: [] }));
const fetched = vi.fn(async () => ({ ok: true, stored: true }));
const converted = vi.fn(async () => ({ ok: true, stored: true }));
vi.mock("../db.server", () => ({ default: {} }));
vi.mock("../stock/stock-fetch.server", () => ({ workerJobs: (...a) => jobs(...a), convertJobs: (...a) => convert(...a), acceptFetched: (...a) => fetched(...a), acceptConverted: (...a) => converted(...a) }));

const { loader, action } = await import("../routes/api.worker.jsx");
const { clearLimits } = await import("../orders/rate-limit.server");

const get = (qs, auth = "Bearer w0rker") => loader({ request: new Request(`https://x.test/api/worker${qs}`, { headers: auth ? { authorization: auth } : {} }) });
const post = (body, auth = "Bearer w0rker", method = "POST") => action({ request: new Request("https://x.test/api/worker", { method, headers: { authorization: auth, "content-type": "application/json" }, body: method === "POST" ? JSON.stringify(body) : undefined }) });

beforeEach(() => {
  process.env.WORKER_SECRET = "w0rker";
  process.env.AUTO_ALLOCATE_SHOPS = "hub.myshopify.com,other.myshopify.com";
  clearLimits();
  jobs.mockClear(); convert.mockClear(); fetched.mockClear(); converted.mockClear();
});

describe("/api/worker", () => {
  it("refuses a wrong or missing secret, and everything when WORKER_SECRET is not set", async () => {
    expect((await get("?what=fetch", "Bearer nope")).status).toBe(401);
    expect((await get("?what=fetch", null)).status).toBe(401);
    expect((await post({ fetched: {} }, "Bearer nope")).status).toBe(401);
    delete process.env.WORKER_SECRET;
    expect((await get("?what=fetch", "Bearer ")).status).toBe(401);
    expect(jobs).not.toHaveBeenCalled();
  });
  it("answers the job lists for the first auto shop, or one named that is on the list", async () => {
    const r = await get("?what=fetch");
    expect(await r.json()).toEqual({ ok: true, on: true, jobs: [{ supplierId: "k" }] });
    expect(jobs.mock.calls[0][1]).toBe("hub.myshopify.com");
    await get("?what=convert&shop=other.myshopify.com");
    expect(convert.mock.calls[0][1]).toBe("other.myshopify.com");
    expect((await get("?what=fetch&shop=evil.myshopify.com")).status).toBe(404);
    expect((await get("?what=bogus")).status).toBe(400);
  });
  it("takes a fetched file or a converted file as base64", async () => {
    await post({ fetched: { supplierId: "k", filename: "a.csv", base64: Buffer.from("A,B\n").toString("base64") } });
    expect(fetched.mock.calls[0][2]).toMatchObject({ supplierId: "k", filename: "a.csv" });
    expect(Buffer.from(fetched.mock.calls[0][2].content).toString()).toBe("A,B\n");
    await post({ converted: { fileId: "f", error: "no table" } });
    expect(converted.mock.calls[0][2]).toMatchObject({ fileId: "f", error: "no table" });
    expect((await post({ nothing: 1 })).status).toBe(400);
    expect((await post({}, "Bearer w0rker", "GET")).status).toBe(405);
  });
  it("passes a refusal from the server code back as its status", async () => {
    fetched.mockResolvedValueOnce({ ok: false, error: "not_found", message: "That supplier was not found." });
    const r = await post({ fetched: { supplierId: "zz" } });
    expect(r.status).toBe(404);
    expect(await r.json()).toEqual({ error: "not_found", message: "That supplier was not found." });
  });
});
