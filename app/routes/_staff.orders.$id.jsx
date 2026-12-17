import { useLoaderData, useParams } from "react-router";
import db from "../db.server";
import { resolveOrderShop } from "../orders/order-scope.server";
import { stateInDb } from "../orders/order-state.server";
import { authenticate } from "../shopify.server";
import OrderDetailPage from "../ui/OrderDetailPage.jsx";

// Which store's records this order page works with: the order's own store when it belongs to another linked store, this store when its records
// live in the app (a sister store), else nothing (the order's own metafield, as always).
export const loader = async ({ request, params }) => {
  const { session } = await authenticate.admin(request);
  if (!/^\d{1,20}$/.test(params.id ?? "")) return { store: null };
  const shop = await resolveOrderShop(db, session.shop, `gid://shopify/Order/${params.id}`);
  if (shop !== session.shop) return { store: shop };
  return { store: (await stateInDb(db, session.shop)) ? session.shop : null };
};

export default function OrderRoute() {
  const { id } = useParams();
  const { store } = useLoaderData();
  return <OrderDetailPage key={id} id={id} store={store} />;
}
