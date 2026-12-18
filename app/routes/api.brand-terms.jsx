import db from "../db.server";
import { scopedDb } from "../orders/scoped-db.server";
import { permShop } from "../staff/home-shop";
import { importBrandTerms, listBrandTerms, saveBrandDiscounts, saveBrandStock, saveBrandTerms } from "../orders/brand-terms.server";
import { authenticate } from "../shopify.server";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const json = (cors, body, status = 200) => cors(Response.json(body, { status }));

// GET: every brand with its terms (credit, proforma or none). Also answers the browser's OPTIONS preflight.
export const loader = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  return json(cors, { brands: await listBrandTerms(await scopedDb(db, session.shop), session.shop) });
};

// POST { brand, stock: "container" | "free" | null }: where the brand's stock comes from (null = the default: Humz and Urban Deco use containers).
// POST { brand, discounts: { regular, prepayment, collection } }: the brand's supplier discounts as percent text.
// POST { brand, terms }: terms is "credit", "proforma" or null to clear. POST { rows: [{ line, brand, terms }] }: a whole spreadsheet at once. Verified staff only.
export const action = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  if (request.method !== "POST") return json(cors, { error: "method_not_allowed" }, 405);
  const staff = staffFromSession(session);
  if (!staff) return json(cors, { error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "brand_terms"); if (no) return json(cors, no, 403); }
  let body;
  try {
    body = await request.json();
  } catch {
    return json(cors, { error: "bad_request" }, 400);
  }
  if (Array.isArray(body?.rows)) {
    const imported = await importBrandTerms(db, session.shop, body.rows, staff);
    return imported.ok ? json(cors, imported) : json(cors, { error: imported.error }, 400);
  }
  if (body && Object.hasOwn(body, "stock")) {
    const saved = await saveBrandStock(db, session.shop, { brand: body.brand, source: body.stock ?? null }, staff);
    return saved.ok ? json(cors, { ok: true }) : json(cors, { error: saved.error }, 400);
  }
  if (body?.discounts && typeof body.discounts === "object") {
    const saved = await saveBrandDiscounts(db, session.shop, { brand: body.brand, ...body.discounts }, staff);
    return saved.ok ? json(cors, { ok: true }) : json(cors, { error: saved.error }, 400);
  }
  const result = await saveBrandTerms(db, session.shop, { brand: body?.brand, terms: body?.terms ?? null }, staff);
  return result.ok ? json(cors, { ok: true }) : json(cors, { error: result.error }, 400);
};
