import db, { baseDb } from "../db.server";
import { moveSharedSetup } from "../orders/shared-config.server";
import { permShop } from "../staff/home-shop";
import { addSite, hubShop, listSites, listStores, saveStore } from "../settings/store-setup.server";
import { ensureSeeded } from "../email/seed/index.server";
import { authenticate } from "../shopify.server";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const json = (cors, body, status = 200) => cors(Response.json(body, { status }));

// GET: every store the app knows ({ stores, sites }). The read-only flag shown is the Render setting READ_ONLY_SHOPS; it cannot be changed here.
export const loader = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  return json(cors, { stores: await listStores(db), sites: (await listSites(db, session.shop)).map((s) => s.code) });
};

// POST { shop, name?, siteCode?, isHub?, linked? }: add a store or save its details; linked: false removes it from the hub (its orders stay saved). Managers only.
export const action = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  if (request.method !== "POST") return json(cors, { error: "method_not_allowed" }, 405);
  const staff = staffFromSession(session);
  if (!staff) return json(cors, { error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "manage_permissions"); if (no) return json(cors, no, 403); }
  let body;
  try {
    body = await request.json();
  } catch {
    return json(cors, { error: "bad_request" }, 400);
  }
  if (body?.addSite) {
    await ensureSeeded(db, session.shop);
    const added = await addSite(db, session.shop, body.addSite);
    return added.ok ? json(cors, { ok: true, stores: await listStores(db), sites: (await listSites(db, session.shop)).map((s) => s.code), code: added.code }) : json(cors, { error: added.error, message: added.message }, 400);
  }
  const oldHub = body?.isHub ? await hubShop(db) : null;
  const done = await saveStore(db, { shop: body?.shop, name: body?.name, siteCode: body?.siteCode, isHub: body?.isHub, linked: body?.linked });
  if (done.ok && oldHub && typeof body?.shop === "string" && oldHub !== body.shop.toLowerCase()) {
    let setup = null;
    try {
      setup = await moveSharedSetup(baseDb, oldHub, body.shop.toLowerCase());
    } catch (error) {
      console.error("Moving the setup to the new hub failed", error?.message ?? error);
    }
    return json(cors, { ok: true, setup, stores: await listStores(db), sites: (await listSites(db, session.shop)).map((s) => s.code) });
  }
  return done.ok ? json(cors, { ok: true, stores: await listStores(db), sites: (await listSites(db, session.shop)).map((s) => s.code) }) : json(cors, { error: done.error, message: done.message }, 400);
};
