// Which brands get their stock from containers; every other brand uses free stock. Set per brand on the Brand terms page (Stock column).
// Without a setting these brands are container brands: Humz, and Urban Deco (its goods are Humz goods, sold under the Urban Deco vendor name).
export const DEFAULT_CONTAINER_BRANDS = ["humz", "urban deco"];

const norm = (vendor) => String(vendor ?? "").trim().toLowerCase();

/** The set of container brands (lower case) from the saved settings: [{ brand, source: "container" | "free" }]. A setting beats the default. */
export function containerBrandSet(rows = []) {
  const set = new Set(DEFAULT_CONTAINER_BRANDS);
  for (const r of rows) {
    if (r.source === "container") set.add(norm(r.brand));
    else if (r.source === "free") set.delete(norm(r.brand));
  }
  return set;
}

/** Does this vendor's stock come in containers? `set` is a Set or array of lower case names; the default brands when not given. */
export function isContainerBrand(vendor, set = DEFAULT_CONTAINER_BRANDS) {
  const names = set instanceof Set ? set : new Set(set);
  return names.has(norm(vendor));
}
