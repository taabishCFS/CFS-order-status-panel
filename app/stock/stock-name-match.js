// Lists with no product codes (Exclusive Sofas and Chairs' lead time statement): the converter writes each row's Product code as "name:<the row's name>"
// and this turns those rows into one row per matching Shopify variant (by SKU), ported from the old stock tool's exclusive_sofas.py.
//  - every significant word of the supplier's name must be in the product's title (the title may have more words);
//  - NEW, AND, THE, MANUAL, POWER and GREY are not required words (the old tool's decision: the mechanism is chosen by the variant's option instead);
//  - a product with several variants: a POWER row goes to the variants whose option says POWER, any other row to the variants that do not (or to all of
//    them when that leaves none); a product with one variant just gets the row.
export const NAME_PREFIX = "name:";
const STOPWORDS = new Set(["NEW", "AND", "THE", "MANUAL", "POWER", "GREY"]);

const tokens = (text) => new Set(String(text ?? "").toUpperCase().replace(/[^\w\s]/g, " ").split(/\s+/).filter((t) => t && !STOPWORDS.has(t)));
const isPower = (text) => /POWER/i.test(String(text ?? ""));
const subset = (needed, have) => [...needed].every((t) => have.has(t));

export const hasNameRows = (rows) => rows.some((r) => String(r.code ?? "").startsWith(NAME_PREFIX));

/** rows with the name rows replaced by one row per matching variant (code = its SKU). Rows with a code are kept as they are. */
export function expandNameRows(items, rows) {
  if (!hasNameRows(rows)) return rows;
  const byProduct = new Map();
  for (const i of items) { if (!byProduct.has(i.productId)) byProduct.set(i.productId, { tokens: tokens(i.productTitle), variants: [] }); byProduct.get(i.productId).variants.push(i); }
  const out = rows.filter((r) => !String(r.code ?? "").startsWith(NAME_PREFIX));
  const done = new Set(out.map((r) => String(r.code).trim().toUpperCase()));
  for (const r of rows) {
    const name = String(r.code ?? "");
    if (!name.startsWith(NAME_PREFIX)) continue;
    const needed = tokens(name.slice(NAME_PREFIX.length));
    if (!needed.size) continue;
    const power = isPower(name);
    for (const p of byProduct.values()) {
      if (!subset(needed, p.tokens)) continue;
      let target = p.variants;
      if (p.variants.length > 1) {
        const picked = p.variants.filter((v) => isPower(v.option) === power);
        if (picked.length) target = picked;
      }
      for (const v of target) {
        const sku = String(v.sku ?? "").trim();
        if (!sku || done.has(sku.toUpperCase())) continue;
        done.add(sku.toUpperCase());
        out.push({ ...r, code: sku });
      }
    }
  }
  return out;
}
