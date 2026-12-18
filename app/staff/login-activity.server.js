// Admin Login Activity (the old "login_logs"): when each staff member opened the app, from where, and when they were last active.
// A person who has made a request in the last 30 minutes is in the same visit; after that the next request starts a new row.

export const VISIT_MS = 30 * 60 * 1000;
export const PAGE_SIZES = [20, 50, 100];

const clip = (v, n) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);

/** The caller's IP from the forwarding headers (Render puts the real one first), or null. */
export function ipOf(request) {
  const fwd = request?.headers?.get?.("x-forwarded-for");
  return clip(fwd ? fwd.split(",")[0] : request?.headers?.get?.("x-real-ip"), 64);
}

/** A short device text from the browser's user agent: "Chrome on Windows". */
export function deviceOf(request) {
  const ua = request?.headers?.get?.("user-agent") ?? "";
  if (!ua) return null;
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}

/** Note that `staff` is using the app now. Starts a new visit when they were last seen more than 30 minutes ago. Never throws. */
export async function recordLogin(db, { shop, store, staff, request, now = new Date() }) {
  try {
    if (!staff?.id || !staff?.name || !db.staffLogin) return;
    const last = await db.staffLogin.findFirst({ where: { shop, staffId: staff.id }, orderBy: { lastSeenAt: "desc" }, select: { id: true, lastSeenAt: true } });
    if (last && now.getTime() - last.lastSeenAt.getTime() < VISIT_MS) {
      await db.staffLogin.update({ where: { id: last.id }, data: { lastSeenAt: now } });
      return;
    }
    await db.staffLogin.create({ data: { shop, store, staffId: staff.id, staffName: staff.name, ip: ipOf(request), device: deviceOf(request), loggedInAt: now, lastSeenAt: now } });
  } catch (error) {
    console.error("Login activity not recorded", error?.message ?? error);
  }
}

const dateOnly = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) && !Number.isNaN(new Date(`${v}T00:00:00Z`).getTime()) ? String(v) : "");

/** Reads the list's query: { user, keyword, from, to, page, ps } with anything odd dropped. A reversed date range is swapped. */
export function parseLoginParams(search) {
  const get = (k) => search.get(k) ?? "";
  let from = dateOnly(get("from"));
  let to = dateOnly(get("to"));
  if (from && to && from > to) [from, to] = [to, from];
  const ps = Number(get("ps"));
  const page = Number(get("page"));
  return { user: clip(get("user"), 64) ?? "", keyword: clip(get("keyword"), 80) ?? "", from, to, page: Number.isInteger(page) && page >= 1 ? page : 1, ps: PAGE_SIZES.includes(ps) ? ps : 20, all: get("all") === "1" };
}

const MAX_ALL = 5000;

/** One page of the log, newest visit first: { rows, total, page, pageCount, users }. `users` is everyone in the log, for the filter. */
export async function listLogins(db, shop, params) {
  const where = { shop };
  if (params.user) where.staffId = params.user;
  if (params.keyword) where.OR = [{ staffName: { contains: params.keyword, mode: "insensitive" } }, { ip: { contains: params.keyword, mode: "insensitive" } }, { store: { contains: params.keyword, mode: "insensitive" } }];
  if (params.from || params.to) where.loggedInAt = { ...(params.from ? { gte: new Date(`${params.from}T00:00:00.000Z`) } : {}), ...(params.to ? { lt: new Date(new Date(`${params.to}T00:00:00.000Z`).getTime() + 86400000) } : {}) };
  const [total, people] = await Promise.all([db.staffLogin.count({ where }), db.staffLogin.groupBy({ by: ["staffId", "staffName"], where: { shop }, orderBy: { staffName: "asc" } })]);
  const size = params.all ? MAX_ALL : params.ps;
  const pageCount = params.all ? 1 : Math.max(1, Math.ceil(total / size));
  const page = params.all ? 1 : Math.min(params.page, pageCount);
  const found = await db.staffLogin.findMany({ where, orderBy: [{ loggedInAt: "desc" }, { id: "desc" }], skip: (page - 1) * size, take: size });
  const rows = found.map((r) => ({ id: r.id, staffId: r.staffId, name: r.staffName, store: r.store, ip: r.ip ?? "", device: r.device ?? "", loggedInAt: r.loggedInAt.toISOString(), lastSeenAt: r.lastSeenAt.toISOString() }));
  return { rows, total, page, pageCount, ps: params.ps, users: people.map((p) => ({ staffId: p.staffId, name: p.staffName })) };
}
