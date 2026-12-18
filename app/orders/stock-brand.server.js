import { containerBrandSet } from "./stock-brand.js";

/** The container brands for this store's setup (the hub's for a linked store): a Set of lower case names. */
export async function containerBrandsOf(db, shop) {
  const rows = db.brandStock ? await db.brandStock.findMany({ where: { shop } }) : [];
  return containerBrandSet(rows);
}
