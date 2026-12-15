import { describe, expect, it, vi } from "vitest";
import { markBalancePaid } from "./mark-paid.server.js";

const gql = (...answers) => vi.fn(async () => ({ json: async () => ({ data: answers.shift() }) }));
const order = (over = {}) => ({ order: { id: "gid://shopify/Order/1", name: "#1", canMarkAsPaid: true, totalOutstandingSet: { shopMoney: { amount: "19.99" } }, ...over } });

describe("markBalancePaid", () => {
  it("marks the order paid in Shopify when a balance is owed", async () => {
    const graphql = gql(order(), { orderMarkAsPaid: { order: { id: "x" }, userErrors: [] } });
    expect(await markBalancePaid(graphql, "gid://shopify/Order/1")).toEqual({ ok: true });
    expect(graphql).toHaveBeenCalledTimes(2);
  });
  it("does nothing when there is no balance, the order is missing, or Shopify will not allow it", async () => {
    expect(await markBalancePaid(gql(order({ totalOutstandingSet: { shopMoney: { amount: "0.00" } } })), "g")).toMatchObject({ code: "no_balance" });
    expect(await markBalancePaid(gql({ order: null }), "g")).toMatchObject({ code: "no_order" });
    expect(await markBalancePaid(gql(order({ canMarkAsPaid: false })), "g")).toMatchObject({ code: "cannot" });
  });
  it("passes on what Shopify refused", async () => {
    const graphql = gql(order(), { orderMarkAsPaid: { order: null, userErrors: [{ message: "Nope" }] } });
    expect(await markBalancePaid(graphql, "g")).toEqual({ ok: false, code: "shopify", message: "Nope" });
  });
});
