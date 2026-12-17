import db from "../db.server";
import { checkStoreRead } from "../orders/store-access.server";
import { withOrderState } from "../orders/order-state.server";
import { authenticate, unauthenticated } from "../shopify.server";
import { staffFromSession } from "../staff/staff.server";

const json = (cors, body, status = 200) => cors(Response.json(body, { status }));

// POST { shop, query, variables }: the order page's Shopify calls for an order of another linked store (or of this store when its records live in
// our table). Queries run on that store with its own saved key. The order's status record is read and saved in our table. The only other
// change allowed is the status tag, and only for verified staff; a read-only store refuses it.
export const action = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  if (request.method !== "POST") return json(cors, { error: "method_not_allowed" }, 405);
  const body = await request.json().catch(() => null);
  const checked = await checkStoreRead(db, session.shop, body);
  if (!checked.ok) return json(cors, { error: checked.error, message: checked.message }, checked.status);
  if (checked.mutation) {
    if (!staffFromSession(session)) return json(cors, { error: "staff_not_verified", message: "Sign in as a staff member to change this order." }, 403);
    const ownerId = checked.variables?.metafields?.[0]?.ownerId ?? checked.variables?.id;
    if (typeof ownerId !== "string" || !(await db.order.findFirst({ where: { shop: checked.shop, orderId: ownerId }, select: { id: true } }))) {
      return json(cors, { error: "not_found", message: "That order is not saved for this store." }, 404);
    }
  }
  try {
    const { admin } = await unauthenticated.admin(checked.shop);
    const res = await withOrderState(db, checked.shop, admin.graphql)(checked.query, { variables: checked.variables });
    return json(cors, await res.json());
  } catch (error) {
    console.error(`Store call for ${checked.shop} failed`, error?.message ?? error);
    return json(cors, { error: "store_unreachable", message: error?.message?.includes("read-only") ? error.message : `${checked.shop} could not be reached: is the app installed on it?` }, 502);
  }
};

// The browser sends an OPTIONS preflight first; authenticate.admin answers it.
export const loader = async ({ request }) => {
  const { cors } = await authenticate.admin(request);
  return cors(Response.json({ error: "method_not_allowed" }, { status: 405 }));
};
