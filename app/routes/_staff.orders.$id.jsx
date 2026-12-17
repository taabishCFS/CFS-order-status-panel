import { useParams, useSearchParams } from "react-router";
import OrderDetailPage from "../ui/OrderDetailPage.jsx";

// `?store=<address>` opens an order that belongs to another linked store (looked at, not changed).
export default function OrderRoute() {
  const { id } = useParams();
  const [search] = useSearchParams();
  return <OrderDetailPage id={id} store={search.get("store")} />;
}
