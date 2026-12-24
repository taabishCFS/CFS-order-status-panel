// A small in-memory stand-in for the database client, just enough for the support tests (equality, in, not, contains, OR, ordering, paging).
const ci = (v) => String(v ?? "").toLowerCase();
function match(row, where = {}) {
  return Object.entries(where).every(([k, cond]) => {
    if (k === "OR") return cond.some((c) => match(row, c));
    if (k === "NOT") return !match(row, cond);
    const v = row[k];
    if (cond && typeof cond === "object" && !(cond instanceof Date)) {
      if ("in" in cond) return cond.in.includes(v);
      if ("not" in cond) return cond.not === null ? v !== null && v !== undefined : v !== cond.not;
      if ("gte" in cond || "lte" in cond) return (!("gte" in cond) || v >= cond.gte) && (!("lte" in cond) || v <= cond.lte);
      if ("has" in cond) return Array.isArray(v) && v.includes(cond.has);
      if ("lt" in cond) return v < cond.lt;
      if ("gt" in cond) return v > cond.gt;
      if ("contains" in cond) return ci(v).includes(ci(cond.contains));
      if ("equals" in cond) return cond.mode === "insensitive" ? ci(v) === ci(cond.equals) : v === cond.equals;
      return true;
    }
    return (v ?? null) === (cond ?? null);
  });
}
function table(rows, defaults = {}, auto = null) {
  let n = 0;
  const sort = (list, orderBy) => {
    const keys = (Array.isArray(orderBy) ? orderBy : orderBy ? [orderBy] : []).map((o) => Object.entries(o)[0]);
    return [...list].sort((a, b) => { for (const [k, d] of keys) { if (a[k] < b[k]) return d === "desc" ? 1 : -1; if (a[k] > b[k]) return d === "desc" ? -1 : 1; } return 0; });
  };
  return {
    rows,
    findMany: async ({ where, orderBy, skip = 0, take, select } = {}) => sort(rows.filter((r) => match(r, where)), orderBy).slice(skip, take ? skip + take : undefined).map((r) => (select ? Object.fromEntries(Object.keys(select).map((k) => [k, r[k]])) : { ...r })),
    findFirst: async ({ where, orderBy } = {}) => { const r = sort(rows.filter((x) => match(x, where)), orderBy)[0]; return r ? { ...r } : null; },
    count: async ({ where } = {}) => rows.filter((r) => match(r, where)).length,
    create: async ({ data }) => { const row = { ...defaults, id: `id${rows.length + 1}`, ...(auto ? { [auto]: ++n } : {}), ...data }; rows.push(row); return { ...row }; },
    update: async ({ where, data }) => { const r = rows.find((x) => match(x, where)); Object.assign(r, data); return { ...r }; },
    upsert: async ({ where, create, update }) => { const r = rows.find((x) => match(x, where)); if (r) { Object.assign(r, update); return { ...r }; } const row = { ...defaults, id: `id${rows.length + 1}`, ...create }; rows.push(row); return { ...row }; },
    updateMany: async ({ where, data }) => { const hit = rows.filter((x) => match(x, where)); hit.forEach((r) => Object.assign(r, data)); return { count: hit.length }; },
    deleteMany: async ({ where }) => { const keep = rows.filter((r) => !match(r, where)); const count = rows.length - keep.length; rows.length = 0; rows.push(...keep); return { count }; },
    groupBy: async ({ by, where }) => {
      const groups = new Map();
      for (const r of rows.filter((x) => match(x, where))) { const key = by.map((b) => r[b]).join("|"); const g = groups.get(key) ?? { ...Object.fromEntries(by.map((b) => [b, r[b]])), _count: { _all: 0 } }; g._count._all += 1; groups.set(key, g); }
      return [...groups.values()];
    },
  };
}

/** A client with the support tables, the order mirror and staff members. `seed` = { orders, staff }. */
export function fakeSupportDb(seed = {}) {
  return {
    supportMailbox: table([], { connection: "none", active: true, defaultDepartment: null }),
    supportDepartment: table([], { keywords: [], staffIds: [], active: true, queue: "support" }),
    supportTicket: table([], { priority: "normal", assignedBy: "auto", brands: [], mergedIntoId: null, kind: "customer", parentId: null, status: "new", customerName: "", ownerId: null, ownerName: null, lastCustomerAt: null, lastStaffAt: null, resolvedAt: null, createdAt: new Date() }, "number"),
    supportMessage: table([], { externalId: null }),
    supportTicketOrder: table([]),
    supportEvent: table([], { detail: "" }),
    supportRule: table([], { note: "" }),
    supportAttachment: table([], { fileUrl: null, filename: "", addedBy: "" }),
    damageItem: table([]),
    supportMailboxAuth: table([], { lastError: null }),
    supplierContact: table(seed.suppliers ?? []),
    shopSetting: table(seed.settings ?? []),
    order: table(seed.orders ?? []),
    orderLine: table(seed.lines ?? []),
    serviceIssue: table([]),
    staffMember: table(seed.staff ?? []),
  };
}
