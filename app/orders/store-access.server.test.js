import { describe, expect, it } from "vitest";
import { canReadStore, canUseStore, checkStoreRead } from "./store-access.server.js";

const db = (linked, hub = null) => ({ store: { findFirst: async ({ where }) => (where.isHub ? (hub ? { shop: hub } : null) : linked.includes(where.shop) && where.linked === true ? { shop: where.shop } : null) } });
const A = "hub.myshopify.com";
const B = "ud.myshopify.com";

describe("canReadStore", () => {
  it("allows two different linked stores, in both directions", async () => {
    expect(await canReadStore(db([A, B]), A, B)).toBe(true);
    expect(await canReadStore(db([A, B]), B, A)).toBe(true);
  });
  it("refuses itself, an unlinked store, an unknown requester and something that is not a store address", async () => {
    expect(await canReadStore(db([A, B]), A, A)).toBe(false);
    expect(await canReadStore(db([A]), A, B)).toBe(false);
    expect(await canReadStore(db([B]), A, B)).toBe(false);
    expect(await canReadStore(db([A, B]), A, "evil.example.com")).toBe(false);
    expect(await canReadStore(db([A, B]), A, undefined)).toBe(false);
  });
});

describe("checkStoreRead", () => {
  const good = { shop: B, query: "query Q { order { id } }", variables: { id: "1" } };
  it("accepts a query on a linked store", async () => {
    expect(await checkStoreRead(db([A, B]), A, good)).toEqual({ ok: true, mutation: false, shop: B, query: good.query, variables: good.variables });
  });
  it("refuses a mutation, an empty or oversized query, and a store that is not linked", async () => {
    expect(await checkStoreRead(db([A, B]), A, { ...good, query: "mutation M { x }" })).toMatchObject({ ok: false, status: 403, error: "read_only" });
    expect(await checkStoreRead(db([A, B]), A, { ...good, query: "mutation OrderCancel($id: ID!) { orderCancel }" })).toMatchObject({ ok: false, status: 403 });
    expect(await checkStoreRead(db([A, B]), A, { ...good, query: "" })).toMatchObject({ ok: false, status: 400 });
    expect(await checkStoreRead(db([A, B]), A, { ...good, query: "q".repeat(20001) })).toMatchObject({ ok: false, status: 400 });
    expect(await checkStoreRead(db([A]), A, good)).toMatchObject({ ok: false, status: 403, error: "not_linked" });
  });
});

describe("the order page's own changes", () => {
  const q = (name) => `#graphql\n  mutation ${name}($id: ID!) { x }`;
  it("allows saving the status record and the status tag on a linked store, flagged as changes", async () => {
    for (const name of ["CfsStatusSave", "CfsTagsAdd", "CfsTagsRemove"]) {
      expect(await checkStoreRead(db([A, B]), A, { shop: B, query: q(name), variables: {} })).toMatchObject({ ok: true, mutation: true });
    }
  });
  it("lets a sister store use the server for its own orders, but not a store that keeps records in its own metafields", async () => {
    expect(await canUseStore(db([A, B], A), B, B)).toBe(true);
    expect(await canUseStore(db([A, B], A), A, A)).toBe(false);
    expect(await canUseStore(db([A, B]), B, B)).toBe(false);
    expect(await canUseStore(db([A, B], A), A, B)).toBe(true);
  });
});
