import { describe, expect, it } from "vitest";
import { guardAdmin, guardContext, isMutation, isReadOnlyShop } from "./read-only.server.js";

const env = { READ_ONLY_SHOPS: " Urban-Test.myshopify.com , other.myshopify.com" };
const admin = () => { const sent = []; return { sent, graphql: async (q) => { sent.push(q); return "ok"; } }; };

describe("read-only shops", () => {
  it("knows which shops are read-only, ignoring case and spaces", () => {
    expect(isReadOnlyShop("urban-test.myshopify.com", env)).toBe(true);
    expect(isReadOnlyShop("cfs.myshopify.com", env)).toBe(false);
    expect(isReadOnlyShop("anything", {})).toBe(false);
    expect(isReadOnlyShop("", env)).toBe(false);
  });
  it("recognises mutations, even after a #graphql comment line", () => {
    expect(isMutation("#graphql\n  mutation X { tagsAdd { x } }")).toBe(true);
    expect(isMutation("mutation X { a }")).toBe(true);
    expect(isMutation("#graphql\n query Q { orders { id } }")).toBe(false);
    expect(isMutation("query Q { a } # mutation")).toBe(false);
  });
  it("lets a read-only store be read but stops every mutation before it is sent", async () => {
    const a = admin();
    const g = guardAdmin(a, "urban-test.myshopify.com", env);
    expect(await g.graphql("query { shop { name } }")).toBe("ok");
    expect(() => g.graphql("#graphql\nmutation M { orderUpdate { x } }")).toThrow(/read-only test store/);
    expect(a.sent).toEqual(["query { shop { name } }"]);
  });
  it("leaves other shops untouched", async () => {
    const a = admin();
    expect(guardAdmin(a, "cfs.myshopify.com", env)).toBe(a);
  });
  it("guards a whole authenticate result", () => {
    const ctx = guardContext({ admin: admin(), session: { shop: "urban-test.myshopify.com" }, cors: 1 }, env);
    expect(() => ctx.admin.graphql("mutation { x }")).toThrow();
    expect(ctx.cors).toBe(1);
    expect(guardContext({ session: {} }, env)).toEqual({ session: {} });
  });
});
