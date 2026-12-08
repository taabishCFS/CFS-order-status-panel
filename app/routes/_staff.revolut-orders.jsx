import PaypalOrdersPage from "../ui/PaypalOrdersPage.jsx";

// The old Revolut Orders report: the same report as Paypal Orders, for Revolut orders only.
export default function RevolutOrders() {
  return <PaypalOrdersPage fixedGateway="revolut" />;
}
