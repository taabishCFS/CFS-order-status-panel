import db from "../db.server";
import { permShop } from "../staff/home-shop";
import { hubShop } from "../settings/store-setup.server";
import { readLogoStage, saveLogo, stageLogo } from "../email/site-logo.server.js";
import { authenticate, unauthenticated } from "../shopify.server";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const json = (cors, body, status = 200) => cors(Response.json(body, { status }));

// This loader answers the browser's OPTIONS preflight.
export const loader = async ({ request }) => {
  const { cors } = await authenticate.admin(request);
  return json(cors, { error: "method_not_allowed" }, 405);
};

// POST { stage: { filename, mimeType, size } } -> where to upload; POST { code, resourceUrl, filename } -> saves the logo of site `code`.
// The file is kept in the hub store's Shopify Files (a sister store may be read-only), so every store reads the same link. Needs "Manage permissions".
export const action = async ({ request }) => {
  const { admin, session, cors } = await authenticate.admin(request);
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
  try {
    let graphql = admin.graphql;
    const hub = await hubShop(db);
    if (hub && hub !== session.shop) graphql = (await unauthenticated.admin(hub)).admin.graphql;
    if (body?.stage) {
      const read = readLogoStage(body.stage);
      if (read.error) return json(cors, { error: read.error, message: read.message }, 400);
      const staged = await stageLogo(graphql, read.value);
      return staged.ok ? json(cors, staged) : json(cors, { error: "shopify", message: staged.message }, 502);
    }
    const done = await saveLogo(db, graphql, session.shop, { code: body?.code, resourceUrl: body?.resourceUrl, filename: body?.filename });
    return done.ok ? json(cors, done) : json(cors, { error: done.error, message: done.message }, done.error === "pending" ? 409 : done.error === "shopify" ? 502 : 400);
  } catch (error) {
    console.error("Site logo failed", error?.message ?? error);
    return json(cors, { error: "failed", message: error?.message ?? "The logo could not be saved." }, 500);
  }
};
