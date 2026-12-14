import { describe, expect, it } from "vitest";
import { buildOrderForms, sizeAndFinish } from "./supplier-order-form.js";

describe("sizeAndFinish", () => {
  it("splits configuration properties into size and the rest, skipping private ones", () => {
    expect(sizeAndFinish({ properties: [{ key: "Size", value: "4ft6" }, { key: "Fabric", value: "Carlton Black" }, { key: "_hidden", value: "x" }] })).toEqual({ size: "4ft6", finish: "Fabric: Carlton Black" });
  });
  it("falls back to the variant text, leaving out Default Title", () => {
    expect(sizeAndFinish({ properties: [], variantTitle: "Oak" })).toEqual({ size: "", finish: "Oak" });
    expect(sizeAndFinish({ variantTitle: "Default Title" })).toEqual({ size: "", finish: "" });
  });
});

describe("buildOrderForms", () => {
  it("makes one form per brand and order with supplier, company, delivery, items and the service email", () => {
    const emails = new Map([["1|Welcome", { brand: "Welcome", orderId: "1", lines: [{ title: "Bed", sku: "CRY001W", variantTitle: null, quantity: 2, properties: [] }] }]]);
    const forms = buildOrderForms({
      emails,
      contacts: new Map([["Welcome", { email: "sales@welcome.test", cc: "", address: "Cibyn Industrial Estate" }]]),
      orderById: new Map([["1", { name: "#1046", email: "alex@example.com", phone: "07700 900000", shippingAddress: JSON.stringify({ name: "Alex Customer", address1: "12 High St", city: "Leicester", zip: "LE1 3LR", phone: "07700 900000" }) }]]),
      siteFor: () => ({ name: "Choice Furniture Superstore", logoUrl: "logo.png", phone: "0116 296 3800", accountsEmail: "accounts@cfs.test", serviceEmail: "service@cfs.test" }),
      company: { legalName: "TDC OF LEICESTER LTD", address: "Unit 1" },
      now: new Date("2026-12-09T10:00:00Z"),
    });
    expect(forms).toEqual([{
      brand: "Welcome", orderName: "#1046", date: "2026-12-09T10:00:00.000Z", logoUrl: "logo.png",
      orderTo: { name: "Welcome", address: "Cibyn Industrial Estate", email: "sales@welcome.test", cc: "" },
      orderFrom: { name: "TDC OF LEICESTER LTD, T/A Choice Furniture Superstore", address: "Unit 1", phone: "0116 296 3800", email: "accounts@cfs.test" },
      deliverTo: { name: "Alex Customer", address: "12 High St\nLeicester\nLE1 3LR\n07700 900000\nalex@example.com" },
      serviceEmail: "service@cfs.test",
      lines: [{ item: "Bed", code: "CRY001W", size: "", finish: "", qty: 2 }],
    }]);
  });
});
