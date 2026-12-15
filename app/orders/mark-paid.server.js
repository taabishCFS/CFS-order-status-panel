// Mark Balance Paid (old order page, super admins only): the money was taken in Shopify admin or elsewhere; this marks the order paid in Shopify,
// and the app's figures follow. Shopify Payments orders do not need it: Shopify already knows they are paid.
const QUERY = `#graphql
query MarkPaid($id: ID!) { order(id: $id) { id name canMarkAsPaid totalOutstandingSet { shopMoney { amount } } } }`;
const MUTATION = `#graphql
mutation MarkPaid($input: OrderMarkAsPaidInput!) {
  orderMarkAsPaid(input: $input) { order { id displayFinancialStatus } userErrors { field message } }
}`;

async function run(graphql, query, variables) {
  const res = await graphql(query, { variables });
  const json = await res.json();
  if (json.errors?.length) throw new Error(json.errors.map((e) => e.message).join("; "));
  return json.data;
}

/** @returns {Promise<{ok:true}|{ok:false,code:"no_order"|"no_balance"|"cannot"|"shopify",message?:string}>} */
export async function markBalancePaid(graphql, orderId) {
  const order = (await run(graphql, QUERY, { id: orderId })).order;
  if (!order) return { ok: false, code: "no_order" };
  if (!(Number(order.totalOutstandingSet?.shopMoney?.amount ?? 0) > 0)) return { ok: false, code: "no_balance" };
  if (!order.canMarkAsPaid) return { ok: false, code: "cannot" };
  const out = (await run(graphql, MUTATION, { input: { id: orderId } })).orderMarkAsPaid;
  if (out.userErrors.length) return { ok: false, code: "shopify", message: out.userErrors.map((e) => e.message).join("; ") };
  return { ok: true };
}
