import db from "../db.server";
import { checkStoreRead } from "../orders/store-access.server";
import { authenticate, unauthenticated } from "../shopify.server";

const json = (cors, body, status = 200) => cors(Response.json(body, { status }));

// POST { shop, query, variables }: run a read-only Shopify query against another linked store, using that store's own saved key.
// The order page uses it to open an order of another store. Mutations are refused.
export const action = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  if (request.method !== "POST") return json(cors, { error: "method_not_allowed" }, 405);
  const body = await request.json().catch(() => null);
  const checked = await checkStoreRead(db, session.shop, body);
  if (!checked.ok) return json(cors, { error: checked.error, message: checked.message }, checked.status);
  try {
    const { admin } = await unauthenticated.admin(checked.shop);
    const res = await admin.graphql(checked.query, { variables: checked.variables });
    return json(cors, await res.json());
  } catch (error) {
    console.error(`Store read for ${checked.shop} failed`, error?.message ?? error);
    return json(cors, { error: "store_unreachable", message: `${checked.shop} could not be read: is the app installed on it?` }, 502);
  }
};

// The browser sends an OPTIONS preflight first; authenticate.admin answers it.
export const loader = async ({ request }) => {
  const { cors } = await authenticate.admin(request);
  return cors(Response.json({ error: "method_not_allowed" }, { status: 405 }));
};
