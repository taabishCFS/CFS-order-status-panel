// The customer's delivery date page on the shop's website: https://<shop>/apps/cfs-delivery/delivery-date?t=<token> (app proxy, signed).
import db from "../db.server";
import { refuseIfLimited } from "../orders/rate-limit.server.js";
import { datePage, messagePage } from "../delivery/delivery-confirm-page";
import { chooseDate, DATE_PATH, loadDatePage } from "../delivery/delivery-date.server";
import { readMailConfig } from "../email/config.server";
import { queueOrderEmails } from "../email/queue-order-emails.server";
import { ensureSeeded } from "../email/seed/index.server";
import { loadDefaultSite } from "../email/default-site.server";
import { runEmailTick } from "../email/worker.server";
import { authenticate } from "../shopify.server";

const PREFIX = /^\/(a|apps|community|tools)\/[A-Za-z0-9_-]{1,30}$/;
const formActionFor = (request) => {
  const prefix = new URL(request.url).searchParams.get("path_prefix") ?? "";
  return PREFIX.test(prefix) ? `${prefix}/delivery-date` : DATE_PATH;
};
const FALLBACK_SITE = { deliveriesEmail: "", phone: "" };
const NO_CACHE = { "Cache-Control": "no-store" };

async function siteFor(shop) {
  try {
    await ensureSeeded(db, shop);
    return (await loadDefaultSite(db, shop)) ?? FALLBACK_SITE;
  } catch {
    return FALLBACK_SITE;
  }
}

// The proxy calls come from Shopify's servers, so a limit per caller address would throttle every customer together: limit per store and per link instead.
const tooMany = (request) => {
  const q = new URL(request.url).searchParams;
  return refuseIfLimited(request, "proxy-shop", { limit: 600, who: q.get("shop") ?? "none" }) ?? (q.get("t") ? refuseIfLimited(request, "proxy-link", { limit: 30, who: q.get("t").slice(0, 80) }) : null);
};

export const loader = async ({ request }) => {
  const limited = tooMany(request);
  if (limited) return limited;
  const { liquid, session } = await authenticate.public.appProxy(request);
  const token = new URL(request.url).searchParams.get("t") ?? "";
  const [data, site] = session ? await Promise.all([loadDatePage(db, { shop: session.shop, token }), siteFor(session.shop)]) : [{ state: "invalid" }, FALLBACK_SITE];
  return liquid(datePage({ data, token, site, formAction: formActionFor(request) }), { headers: NO_CACHE });
};

export const action = async ({ request }) => {
  const limited = tooMany(request);
  if (limited) return limited;
  const { liquid, session } = await authenticate.public.appProxy(request);
  const form = await request.formData();
  const token = String(form.get("t") ?? "");
  const show = (args) => liquid(datePage({ token, formAction: formActionFor(request), ...args }), { headers: NO_CACHE });
  if (!session) return show({ data: { state: "invalid" }, site: FALLBACK_SITE });
  const shop = session.shop;
  const site = await siteFor(shop);
  const config = readMailConfig(process.env);
  const result = await chooseDate(db, {
    shop,
    token,
    date: String(form.get("date") ?? ""),
    // The legacy "Delivery Confirmation" email, with a copy to the deliveries address.
    queue: async ({ orderId, lineIds, date }) => {
      const sent = await queueOrderEmails(db, { shop, orderId, request: { templateKey: "delivery.date_chosen", lineIds, extras: { deliveryDate: date }, copyTo: "deliveries" }, actor: { id: null, name: "By Customer" }, config });
      if (sent.ok) void runEmailTick({ db }).catch((e) => console.error("Email send pass failed", e?.message ?? e));
    },
  });
  if (result.ok) return liquid(messagePage({ order: result.order, site, kind: "ok", title: "Thank you for your confirmation.", text: "We have recorded your delivery date." }), { headers: NO_CACHE });
  if (result.code === "bad_date") return show({ data: await loadDatePage(db, { shop, token }), site, error: "Please choose a date from the list." });
  return show({ data: { state: "invalid" }, site });
};
