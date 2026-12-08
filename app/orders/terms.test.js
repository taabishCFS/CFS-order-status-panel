import { describe, expect, it } from "vitest";
import { termsHtml } from "./terms.js";

describe("terms text", () => {
  it("puts the brand's email into the offers line, and leaves it out when there is none", () => {
    expect(termsHtml("service@brand.test")).toContain("via email at service@brand.test or call us at");
    const none = termsHtml("");
    expect(none).toContain("call us at");
    expect(none).not.toContain("via email at");
    expect(none).not.toContain("@cfsonline");
  });
});
