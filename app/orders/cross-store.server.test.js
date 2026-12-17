import { describe, expect, it, vi } from "vitest";
import { acrossStores } from "./cross-store.server.js";

const Q = "query C($ids: [ID!]!) { nodes(ids: $ids) { id } }";
const reply = (nodes) => async () => new Response(JSON.stringify({ data: { nodes } }));

describe("acrossStores", () => {
  it("fills the ids the first store does not know from the other stores, in place", async () => {
    const other = vi.fn(async () => async (_q, o) => new Response(JSON.stringify({ data: { nodes: o.variables.ids.map((id) => ({ id: `${id}!` })) } })));
    const g = acrossStores(reply([{ id: "a" }, null, null]), [other]);
    expect((await (await g(Q, { variables: { ids: ["a", "b", "c"] } })).json()).data.nodes).toEqual([{ id: "a" }, { id: "b!" }, { id: "c!" }]);
  });
  it("does not ask the other stores when nothing is missing, or for a query that is not by ids", async () => {
    const other = vi.fn();
    await acrossStores(reply([{ id: "a" }]), [other])(Q, { variables: { ids: ["a"] } });
    await acrossStores(reply([null]), [other])("query { shop { name } }", { variables: {} });
    expect(other).not.toHaveBeenCalled();
  });
  it("leaves an item blank when another store cannot be read, and is the plain client with no other store", async () => {
    const g = acrossStores(reply([null]), [async () => { throw new Error("no key"); }]);
    expect((await (await g(Q, { variables: { ids: ["x"] } })).json()).data.nodes).toEqual([null]);
    const plain = reply([]);
    expect(acrossStores(plain, [])).toBe(plain);
  });
});
