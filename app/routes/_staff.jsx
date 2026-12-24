import { useEffect, useState } from "react";
import { Outlet, isRouteErrorResponse, useLoaderData, useRouteError } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { AppProvider } from "@shopify/shopify-app-react-router/react";
import db from "../db.server";
import { authenticate } from "../shopify.server";
import { ensureStore, refreshVendorsIfStale } from "../settings/store-setup.server";
import { isReadOnlyShop } from "../settings/read-only.server";
import { setShop } from "../ui/orderLink";
import StaffMenu from "../ui/StaffMenu.jsx";
import { setReadOnly } from "../../extensions/cfs-order-status/src/readOnly";

// The staff app's frame: signs the staff member in through Shopify, loads Polaris and App Bridge, and shows the page.
// Every staff page (Dashboard, Delivery Booked, ...) is a child of this route.
export const loader = async ({ request }) => {
  const { session, admin } = await authenticate.admin(request);
  // Keep the store's brand list current without making the page wait for it (it is read again on the next page).
  void ensureStore(db, session.shop);
  void refreshVendorsIfStale(db, session.shop, admin.graphql);
  return { apiKey: process.env.SHOPIFY_API_KEY || "", readOnly: isReadOnlyShop(session.shop), shop: session.shop };
};

// Phone rules for every staff page: nothing may be wider than the screen; wide tables scroll sideways inside their own box;
// toolbars and fields fill the row; the big two- and three-column order layouts stack.
const MOBILE_CSS = `
html, body { max-width: 100%; overflow-x: hidden; }
img, video, canvas, svg { max-width: 100%; height: auto; }
s-page { width: 100%; min-width: 0; box-sizing: border-box; }
.cfs-barwrap, .cfs-tblwrap { width: 100%; box-sizing: border-box; flex: none; }
@media (max-width: 700px) {
  s-page, s-section, s-stack, s-grid, s-box { min-width: 0; max-width: 100%; }
  s-table { display: block; max-width: 100%; overflow-x: auto; }
  s-table-header-row, s-table-row { min-width: 640px; }
  .cfs-bar { padding: 8px; }
  .cfs-bar > *, .cfs-bar select, .cfs-bar input[type=search], .cfs-bar input.cfs-wide, .cfs-bar input[type=date], .cfs-bar input[type=text] { max-width: 100%; min-width: 0; }
  .cfs-bar select, .cfs-bar input[type=search], .cfs-bar input.cfs-wide { width: 100%; }
  .cfs-barwrap, .cfs-tblwrap { max-width: 100%; }
  .cfs-pills { max-width: 100%; }
  table.cfs-tbl th, table.cfs-tbl td { padding: 8px 6px; }
  input, select, textarea { max-width: 100%; box-sizing: border-box; }
}
`;

export default function StaffLayout() {
  const { apiKey, readOnly, shop } = useLoaderData();
  setShop(shop); // the new-tab links need the store name, which the page address only has on the first load
  setReadOnly(Boolean(readOnly)); // before any page runs, so its saves are blocked from the first click
  // The pages draw themselves in the browser (they fetch their data there), so the server sends only the frame.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return (
    <AppProvider embedded apiKey={apiKey}>
      <style>{MOBILE_CSS}</style>
      <s-app-nav>
        <s-link href="/dashboard">Dashboard</s-link>
        <s-link href="/orders-by-brand">Orders by Brand</s-link>
        <s-link href="/book-delivery">Delivery Booking</s-link>
        <s-link href="/delivery-booked">Delivery Booked</s-link>
        <s-link href="/support">Support</s-link>
        <s-link href="/settings">Settings</s-link>
      </s-app-nav>
      {ready ? <StaffMenu /> : null}
      {ready && readOnly ? <s-banner tone="warning">This is a read-only test store. You can look at everything, but nothing is sent to Shopify, so changes that need Shopify will not save.</s-banner> : null}
      {ready ? <Outlet /> : null}
    </AppProvider>
  );
}

// Shopify needs these to carry the sign-in through redirects and to keep the page embeddable.
// On a first visit Shopify's sign-in answers with a short "bounce" page (status 200) that fetches a session token and reloads.
// boundary.error spots that answer by its class name, which the minified browser bundle renames, so in the browser it threw the
// answer on and React Router showed a bare "200". isRouteErrorResponse does not depend on the name, so the bounce page shows and reloads.
export function ErrorBoundary() {
  const error = useRouteError();
  if (isRouteErrorResponse(error)) return <div dangerouslySetInnerHTML={{ __html: error.data || "Handling response" }} />;
  return boundary.error(error);
}

export const headers = (headersArgs) => boundary.headers(headersArgs);
