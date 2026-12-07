import { describe, expect, it } from "vitest";
import { buildTrustpilotInvitation } from "./trustpilot-invitation.js";

const json = (html) => JSON.parse(html.match(/<script type="application\/json\+trustpilot">\n([\s\S]*)\n<\/script>/)[1]);

describe("buildTrustpilotInvitation", () => {
  it("uses the old subject and carries the customer, the order number and the products", () => {
    const m = buildTrustpilotInvitation({
      siteName: "CFS", orderNumber: "#1040", customerName: "Jane Smith", customerEmail: "jane@example.com",
      products: [{ productUrl: "https://shop.example/p/oak", imageUrl: "https://cdn.example/oak.jpg", name: "Oak Table", sku: "OAK-1", brand: "Actona" }],
    });
    expect(m.subject).toBe("CFS Trustpilot Review Request : 1040");
    expect(m.html).toContain("CFS Trustpilot Review Request : 1040");
    expect(m.html).toContain("Oak Table");
    expect(m.html).toContain("OAK-1");
    expect(json(m.html)).toEqual({
      recipientName: "Jane Smith", recipientEmail: "jane@example.com", referenceId: "1040",
      products: [{ productUrl: "https://shop.example/p/oak", imageUrl: "https://cdn.example/oak.jpg", name: "Oak Table", sku: "OAK-1", brand: "Actona" }],
    });
  });
  it("leaves out product details that are not known", () => {
    const m = buildTrustpilotInvitation({ siteName: "CFS", orderNumber: "UD3241", customerName: "A B", customerEmail: "a@b.c", products: [{ name: "Chair", sku: "", brand: undefined }] });
    expect(json(m.html).products).toEqual([{ name: "Chair" }]);
  });
  it("cannot be broken out of the script block by what customers type", () => {
    const m = buildTrustpilotInvitation({ siteName: "CFS", orderNumber: "1", customerName: '</script><img src=x onerror=alert(1)>', customerEmail: "a@b.c", products: [{ name: "<b>x</b>" }] });
    expect(m.html.match(/<\/script>/g)).toHaveLength(1);
    expect(m.html).not.toContain("<img");
    expect(json(m.html).recipientName).toBe("</script><img src=x onerror=alert(1)>");
  });
  it("escapes the visible heading", () => {
    expect(buildTrustpilotInvitation({ siteName: "A<b>", orderNumber: "1", customerName: "", customerEmail: "", products: [] }).html).toContain("A&lt;b&gt; Trustpilot");
  });
});
