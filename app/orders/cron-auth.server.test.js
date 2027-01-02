import { describe, expect, it } from "vitest";
import { refuseUnlessCron } from "./cron-auth.server.js";

const req = (auth) => new Request("https://x.test/api/cron/x", { headers: auth ? { authorization: auth } : {} });

describe("the timer's bearer check", () => {
  it("lets the right secret through", () => {
    expect(refuseUnlessCron(req("Bearer s3cret"), "s3cret")).toBeNull();
    expect(refuseUnlessCron(req("bearer s3cret"), "s3cret")).toBeNull();
  });
  it("refuses a wrong, missing or different-length secret with 401", async () => {
    for (const auth of ["Bearer nope", "Bearer s3cre", "", undefined]) {
      const r = refuseUnlessCron(req(auth), "s3cret");
      expect(r.status).toBe(401);
      expect(await r.json()).toEqual({ error: "not_allowed" });
    }
  });
  it("refuses everything when no secret is configured", () => {
    expect(refuseUnlessCron(req("Bearer "), "").status).toBe(401);
    expect(refuseUnlessCron(req(undefined), undefined).status).toBe(401);
  });
});
