// Lets a list that is written for one store show every linked store's orders. Pass this in place of the database client to a list's
// read function: for the models that belong to an order (the order, its lines, bookings, supplier payments, issues ...) every read that asks
// for this store's rows asks for the rows of all the stores in scope instead. Settings that belong to one store (brand terms, vans, areas,
// stock, staff ...) are never widened, so they stay this store's. Only reads are widened; writes go to the client as they are.
import { storeScope } from "./store-scope.server.js";

export const ORDER_MODELS = [
  "order", "orderLine", "lineSupplierInvoice", "linePayment", "payListLine", "lineConfiguration", "emailOutbox", "refundRequest", "orderOpen",
  "deliveryNotePrint", "freeStockAllocation", "containerAllocation", "lineProcessed", "lineChase", "deliveryBooking", "deliveryHistory",
  "lineReschedule", "minervaPayment", "lineReturnAction", "feedbackCall", "serviceIssue", "creditNote", "damageItem", "orderNote", "orderReview",
  "proformaFile", "proformaLink", "orderState",
];
const READS = ["findMany", "findFirst", "count", "groupBy", "aggregate"];

/** The same `args` with every `shop: <own>` (at any depth of the filter) turned into `shop: { in: shops }`. */
export function widen(args, own, shops) {
  const walk = (v) => {
    if (Array.isArray(v)) return v.map(walk);
    if (!v || typeof v !== "object" || v instanceof Date) return v;
    const out = {};
    for (const [k, x] of Object.entries(v)) out[k] = k === "shop" && x === own ? { in: shops } : walk(x);
    return out;
  };
  return args && typeof args === "object" ? { ...args, ...(args.where ? { where: walk(args.where) } : {}), ...(args.having ? { having: walk(args.having) } : {}) } : args;
}

/** `db` itself when this store sees only its own orders, else a client whose order reads cover every linked store in scope. */
export async function scopedDb(db, ownShop) {
  const { shops } = await storeScope(db, ownShop);
  if (!Array.isArray(shops)) return db;
  const models = new Map();
  const wrap = (name) => {
    const delegate = db[name];
    if (!delegate) return delegate;
    return new Proxy(delegate, {
      get(target, prop) {
        const value = Reflect.get(target, prop);
        return typeof value === "function" ? (READS.includes(prop) ? (args) => value.call(target, widen(args, ownShop, shops)) : value.bind(target)) : value;
      },
    });
  };
  return new Proxy(db, {
    get(target, prop) {
      if (typeof prop === "string" && ORDER_MODELS.includes(prop)) {
        if (!models.has(prop)) models.set(prop, wrap(prop));
        return models.get(prop);
      }
      const value = Reflect.get(target, prop);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}
