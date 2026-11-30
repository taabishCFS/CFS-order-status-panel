import { describe, expect, it, vi } from "vitest";

// Each route that changes data under a permission refuses before doing anything, with the refusal's message.
const asked = [];
vi.mock("../staff/permissions.server", () => ({
  refusal: async (_db, _shop, _staff, key) => { asked.push(key); return { error: "no_permission", message: `You do not have the "${key}" permission. Ask a manager.` }; },
}));
vi.mock("../db.server", () => ({ default: {} }));
const session = { shop: "s.myshopify.com", isOnline: true, onlineAccessInfo: { associated_user: { id: 9, first_name: "Sam", last_name: "Patel" } } };
vi.mock("../shopify.server", () => ({ authenticate: { admin: async () => ({ session, admin: { graphql: () => { throw new Error("Shopify must not be called"); } }, cors: (r) => r }) } }));

const post = (body = {}) => new Request("https://app.test/x", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const ROUTES = [
  ["api.suppliers.jsx", "process_order", {}],
  ["api.orders.$id.supplier-invoices.jsx", "pay_suppliers", { id: "5" }],
  ["api.orders.$id.product.jsx", "edit_orders", { id: "5" }],
  ["api.orders.$id.contact.jsx", "edit_orders", { id: "5" }],
  ["api.lines.configuration.jsx", "edit_orders", {}],
  ["api.emails.bulk.jsx", "edit_orders", {}],
];

describe("permission gates", () => {
  for (const [file, key, params] of ROUTES) {
    it(`${file} needs ${key}`, async () => {
      asked.length = 0;
      const route = await import(`../routes/${file}`);
      const res = await route.action({ request: post(), params });
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "no_permission", message: `You do not have the "${key}" permission. Ask a manager.` });
      expect(asked).toEqual([key]);
    });
  }
});
