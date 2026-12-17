import db from "../db.server";
import { scopedDb } from "../orders/scoped-db.server";
import { permShop } from "../staff/home-shop";
import { listBrands } from "../orders/list-query.server";
import { copyBrandSettings, copyPermissions, getDefaultSite, hubShop, listSites, refreshVendors, setDefaultSite } from "../settings/store-setup.server";
import { authenticate } from "../shopify.server";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const json = (cors, body, status = 200) => cors(Response.json(body, { status }));

// GET: how this store is set up ({ defaultSite, sites, hub, brands }). `hub` is true when settings can be copied from the hub store.
export const loader = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  const hub = await hubShop(db);
  return json(cors, { defaultSite: await getDefaultSite(db, session.shop), sites: (await listSites(db, session.shop)).map((s) => s.code), hub: Boolean(hub && hub !== session.shop), brands: (await listBrands(await scopedDb(db, session.shop), session.shop)).length });
};

// POST { action: "site", site } | { action: "refresh" } | { action: "copy_brands" } | { action: "copy_permissions" }. Managers only, except refresh.
export const action = async ({ request }) => {
  const { session, admin, cors } = await authenticate.admin(request);
  if (request.method !== "POST") return json(cors, { error: "method_not_allowed" }, 405);
  const staff = staffFromSession(session);
  if (!staff) return json(cors, { error: "staff_not_verified" }, 403);
  let body;
  try {
    body = await request.json();
  } catch {
    return json(cors, { error: "bad_request" }, 400);
  }
  const shop = session.shop;
  if (body?.action !== "refresh") { const no = await refusal(db, permShop(session), staff, "manage_permissions"); if (no) return json(cors, no, 403); }
  try {
    if (body?.action === "site") {
      const done = await setDefaultSite(db, shop, body.site);
      return done.ok ? json(cors, { ok: true, site: done.site }) : json(cors, { error: done.error, message: done.message }, 400);
    }
    if (body?.action === "refresh") return json(cors, { ok: true, vendors: await refreshVendors(db, shop, admin.graphql) });
    if (body?.action === "copy_brands") {
      await refreshVendors(db, shop, admin.graphql);
      const done = await copyBrandSettings(db, { shop, brands: await listBrands(db, shop) });
      return done.ok ? json(cors, done) : json(cors, { error: done.error }, 403);
    }
    if (body?.action === "copy_permissions") {
      const done = await copyPermissions(db, { shop });
      return done.ok ? json(cors, done) : json(cors, { error: done.error }, 403);
    }
    return json(cors, { error: "bad_request" }, 400);
  } catch (error) {
    console.error(`Store setup ${body?.action} failed for ${shop}`, error?.message ?? error);
    return json(cors, { error: "failed", message: error?.message ?? "The store could not be set up." }, 500);
  }
};
