// Which staff may do the restricted actions. The old system asked for a password; here each person has a tick-list instead.
// Until someone has been given "manage_permissions" nobody is restricted (so nothing breaks before the list is set up).
import { recordLogin } from "./login-activity.server.js";

export const PERMISSIONS = [
  { key: "delivery_charges", label: "Change delivery and service charges", detail: "The Delivery & services box on an order." },
  { key: "refunds", label: "Work the refund list", detail: "Refunded, Save, Add Order and Remove on the Refund Orders List." },
  { key: "delivery_notes", label: "Print delivery notes", detail: "Print Delivery Note on an order." },
  { key: "process_order", label: "Process Order and chase suppliers", detail: "Process Order and Chase Up buttons: email the supplier and set Order in Progress." },
  { key: "book_delivery", label: "Book and reschedule deliveries", detail: "The Delivery Booking box on an order: set the date, van and drop, or reschedule." },
  { key: "pay_suppliers", label: "Pay suppliers", detail: "Pay To Supplier and Supplier Paid: edit costs and invoice numbers, mark lines paid or unpaid." },
  { key: "van_management", label: "Edit drivers, vans and slots", detail: "The Van Management page." },
  { key: "marketing_sales", label: "See the Marketing Sales Report", detail: "The Marketing Sales Report page and its CSV (Downloads)." },
  { key: "stock", label: "Edit free stock, SBTS and containers", detail: "Add, import, edit, delete and mark collected on the Stock, SBTS / Display and Containers pages, and give stock to an order or take it back." },
  { key: "credit_notes", label: "Work the credit notes", detail: "Change amounts and mark credit notes received or used on the Credit Note page." },
  { key: "damage_items", label: "Add and delete damage photos", detail: "The Damage Items box on an order and Delete on the Damage Item(s) page." },
  { key: "clearance_csv", label: "Download the Clearance CSV", detail: "The CSV on Clearance Ordered Items, which shows the Shopify cost." },
  { key: "resend_invoice", label: "Resend invoices", detail: "Resend Invoice on an order (emails the customer)." },
  { key: "brand_terms", label: "Change brand terms", detail: "The Brand terms page: credit or pro-forma per brand, and its import." },
  { key: "email_templates", label: "Edit email templates", detail: "Save, reset and send tests on the Email templates page." },
  { key: "edit_orders", label: "Edit order items, address and email customers", detail: "Add New Product and configuration changes on an order (they change what the customer pays), changing the order's email, phone or delivery address, and Send Bulk Email on Orders by Brand." },
  { key: "mark_balance_paid", label: "Mark balance paid", detail: "Mark Balance Paid under Totals on an order: marks the order paid in Shopify once the money has been taken." },
  { key: "support_reply", label: "Work support tickets", detail: "The Support tickets page: log a ticket, change its status, department and owner, add notes and link orders." },
  { key: "support_manage", label: "Manage support settings", detail: "The Support settings page: which staff work each department, the words that sort tickets, and the mailboxes." },
  { key: "manage_permissions", label: "Manage permissions", detail: "Open this page and change what other staff can do." },
];
export const PERMISSION_KEYS = PERMISSIONS.map((p) => p.key);
const MANAGE = "manage_permissions";
// One tick that grants everything, including any permission added later. It is stored in the same list as the others.
export const SUPER_ADMIN = "super_admin";
const STORED_KEYS = [...PERMISSION_KEYS, SUPER_ADMIN];
const isManagerKeys = (keys) => (keys ?? []).includes(MANAGE) || (keys ?? []).includes(SUPER_ADMIN);

/** Remember a verified staff member (name and last seen) so they can be listed on the permissions page. Returns their stored record. */
export async function recordStaff(db, shop, staff, visit = null) {
  if (!staff?.id || !staff?.name) return null;
  if (visit?.request) await recordLogin(db, { shop, store: visit.store ?? shop, staff, request: visit.request });
  const email = staff.email ? String(staff.email).toLowerCase() : null;
  const byId = await rowFor(db, shop, staff.id);
  const byEmail = email ? await db.staffMember.findFirst({ where: { shop, email } }) : null;
  let target = byId ?? byEmail;
  if (byId && byEmail && byId.staffId !== byEmail.staffId) target = await mergeStaff(db, shop, byEmail, byId);
  if (!target) {
    if (!email) {
      return db.staffMember.upsert({
        where: { shop_staffId: { shop, staffId: staff.id } },
        create: { shop, staffId: staff.id, name: staff.name, lastSeenAt: new Date() },
        update: { name: staff.name, lastSeenAt: new Date() },
      });
    }
    return db.staffMember.create({ data: { shop, staffId: staff.id, name: staff.name, email, lastSeenAt: new Date() } });
  }
  const aliases = new Set(target.aliases ?? []);
  if (target.staffId !== staff.id) aliases.add(staff.id);
  return db.staffMember.update({
    where: { shop_staffId: { shop, staffId: target.staffId } },
    data: { name: staff.name, lastSeenAt: new Date(), ...(email ? { email } : {}), ...(aliases.size !== (target.aliases ?? []).length ? { aliases: [...aliases] } : {}) },
  });
}

/** The row for this Shopify user id: its own, or one it is an alias of (the same person on another store). */
async function rowFor(db, shop, id) {
  return (await db.staffMember.findFirst({ where: { shop, staffId: id } })) ?? (await db.staffMember.findFirst({ where: { shop, aliases: { has: id } } }));
}

/** Two rows for one person: keep the one with more permissions (the older on a tie), join their permissions and ids, delete the other. */
async function mergeStaff(db, shop, older, newer) {
  const keep = (newer.keys ?? []).length > (older.keys ?? []).length ? newer : older;
  const drop = keep === older ? newer : older;
  const keys = [...new Set([...(keep.keys ?? []), ...(drop.keys ?? [])])];
  const aliases = [...new Set([...(keep.aliases ?? []), ...(drop.aliases ?? []), drop.staffId])].filter((a) => a !== keep.staffId);
  await db.staffMember.delete({ where: { shop_staffId: { shop, staffId: drop.staffId } } });
  await db.staffMember.update({ where: { shop_staffId: { shop, staffId: keep.staffId } }, data: { keys, aliases } });
  return { ...keep, keys, aliases };
}

/** Has anyone been given "manage_permissions"? Before that, nobody is restricted. */
export async function isRestricted(db, shop) {
  return (await db.staffMember.count({ where: { shop, OR: [{ keys: { has: MANAGE } }, { keys: { has: SUPER_ADMIN } }] } })) > 0;
}

/**
 * What this staff member may do: { restricted, keys, canManage }.
 * When nobody is restricted yet, everyone gets every permission. An unverified caller (null) gets nothing.
 */
export async function permissionsFor(db, shop, staff) {
  if (!staff?.id) return { restricted: false, keys: [], canManage: false };
  const restricted = await isRestricted(db, shop);
  if (!restricted) return { restricted: false, keys: [...PERMISSION_KEYS], canManage: true };
  const row = await rowFor(db, shop, staff.id);
  if ((row?.keys ?? []).includes(SUPER_ADMIN)) return { restricted: true, keys: [...PERMISSION_KEYS], canManage: true, superAdmin: true };
  const keys = (row?.keys ?? []).filter((k) => PERMISSION_KEYS.includes(k));
  return { restricted: true, keys, canManage: keys.includes(MANAGE) };
}

/** null when this staff member may do `key`, otherwise the { error, message } body to send back with status 403. */
export async function refusal(db, shop, staff, key) {
  if (await can(db, shop, staff, key)) return null;
  const label = PERMISSIONS.find((p) => p.key === key)?.label ?? key;
  return { error: "no_permission", message: `You do not have the "${label}" permission. Ask a manager.` };
}

/** True when this staff member may do `key`. */
export async function can(db, shop, staff, key) {
  const p = await permissionsFor(db, shop, staff);
  return p.keys.includes(key);
}

/** Everyone who has opened the app, newest activity first, with their permissions. */
export async function listStaff(db, shop) {
  const rows = await db.staffMember.findMany({ where: { shop }, orderBy: [{ name: "asc" }, { id: "asc" }] });
  return rows.map((r) => ({ staffId: r.staffId, name: r.name, keys: (r.keys ?? []).filter((k) => STORED_KEYS.includes(k)), lastSeenAt: r.lastSeenAt?.toISOString?.() ?? null }));
}

/**
 * Set one person's permissions. Only a manager may do this (anyone, while nobody is restricted yet).
 * Returns { ok: true } or { ok: false, error }: "forbidden", "bad_request", "not_found", "last_manager" (it would leave nobody able to manage).
 */
export async function setStaffPermissions(db, shop, actor, staffId, keys) {
  const mine = await permissionsFor(db, shop, actor);
  if (!mine.canManage) return { ok: false, error: "forbidden" };
  if (typeof staffId !== "string" || !staffId || !Array.isArray(keys) || !keys.every((k) => STORED_KEYS.includes(k))) return { ok: false, error: "bad_request" };
  const clean = [...new Set(keys)];
  const target = await db.staffMember.findFirst({ where: { shop, staffId } });
  if (!target) return { ok: false, error: "not_found" };
  if (mine.restricted && isManagerKeys(target.keys) && !isManagerKeys(clean)) {
    const managers = await db.staffMember.count({ where: { shop, OR: [{ keys: { has: MANAGE } }, { keys: { has: SUPER_ADMIN } }] } });
    if (managers <= 1) return { ok: false, error: "last_manager" };
  }
  await db.staffMember.update({ where: { shop_staffId: { shop, staffId } }, data: { keys: clean, updatedBy: actor?.name ?? null } });
  return { ok: true };
}
