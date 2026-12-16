// Add New Product: search the shop's products, then add one to the order (or swap it for a ticked line).
// Calls return { ok: false, message } instead of throwing.
import { callBackendResult } from './backend';

export interface ProductChoice {
  id: string;
  productTitle: string;
  variantTitle: string;
  sku: string;
  priceMinor: number;
  productId?: string; // the Shopify product's number
  configurable?: boolean; // a configurator product: colours and the like on top of the size
  sizeLabel?: string;
}

export interface Range {
  id: string;
  title: string;
}

export const MAX_QTY = 24;

/** "Oslo Sideboard (Oak) · HN-OSL · £119.99" for the picker. */
export function choiceLabel(c: ProductChoice): string {
  const option = c.variantTitle && c.variantTitle !== 'Default Title' ? ` (${c.variantTitle})` : '';
  return `${c.productTitle}${option}${c.sku ? ` · ${c.sku}` : ''} · £${(c.priceMinor / 100).toFixed(2)}`;
}

/** The quantity as a whole number from 1 to 24, or null. */
export function quantityOf(text: string): number | null {
  const n = Number(text.trim());
  return text.trim() !== '' && Number.isInteger(n) && n >= 1 && n <= MAX_QTY ? n : null;
}

function problem(status: number, body: { error?: string; message?: string } | null): string {
  switch (body?.error) {
    case 'no_permission': return body?.message ?? 'You do not have permission for this. Ask a manager.';
    case 'staff_not_verified': return 'Only a verified staff member can change the products on an order.';
    case 'bad_product': return 'Choose a product from the list.';
    case 'bad_choices': return 'The options chosen were not understood. Choose them again.';
    case 'choices_refused': return choicesRefusal((body as { errors?: { code: string; group?: string }[] }).errors ?? []);
    case 'configurator_unavailable': return 'The price of the options could not be checked just now (the configurator did not answer). Nothing was added. Try again in a moment.';
    case 'bad_quantity': return `Enter a quantity from 1 to ${MAX_QTY}.`;
    case 'shopify_unavailable': return 'Shopify could not be read just now. Try again shortly.';
    case 'shopify_rejected': return `Shopify did not accept the change: ${body.message ?? 'no reason given'}`;
    default: return `The server answered with status ${status}.`;
  }
}

const failure = (e: unknown) => ({ ok: false as const, message: e instanceof Error ? e.message : String(e) });

async function lookup<T>(orderNumber: string, query: string, key: string, fetchFn: typeof fetch): Promise<{ ok: true; items: T[] } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult(`api/orders/${orderNumber}/product?${query}`, undefined, fetchFn);
    const body = res.body as Record<string, unknown> | null;
    const list = body?.[key];
    return res.ok && Array.isArray(list) ? { ok: true, items: list as T[] } : { ok: false, message: problem(res.status, body as { error?: string; message?: string } | null) };
  } catch (e) {
    return failure(e);
  }
}

/** Every brand, for the Brand list. */
export const loadBrands = (orderNumber: string, fetchFn: typeof fetch = fetch) => lookup<string>(orderNumber, 'brands=1', 'brands', fetchFn);
/** The ranges of one brand. An empty list means "No ranges are available for this brand". */
export const loadRanges = (orderNumber: string, brand: string, fetchFn: typeof fetch = fetch) => lookup<Range>(orderNumber, `brand=${encodeURIComponent(brand)}`, 'ranges', fetchFn);
/** The products of one brand inside one range. */
export const loadRangeProducts = (orderNumber: string, brand: string, rangeId: string, fetchFn: typeof fetch = fetch) => lookup<ProductChoice>(orderNumber, `brand=${encodeURIComponent(brand)}&range=${encodeURIComponent(rangeId)}`, 'products', fetchFn);

/** "626881 - A Line White Oak" for the Product list: code first, then the name (and option). */
export function productOptionLabel(c: ProductChoice): string {
  const option = c.variantTitle && c.variantTitle !== 'Default Title' ? ` (${c.variantTitle})` : '';
  return `${c.sku ? `${c.sku} - ` : ''}${c.productTitle}${option}`;
}

export async function searchProducts(orderNumber: string, text: string, fetchFn: typeof fetch = fetch): Promise<{ ok: true; products: ProductChoice[] } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult(`api/orders/${orderNumber}/product?q=${encodeURIComponent(text.trim())}`, undefined, fetchFn);
    const body = res.body as { products?: ProductChoice[]; error?: string; message?: string } | null;
    return res.ok && body?.products ? { ok: true, products: body.products } : { ok: false, message: problem(res.status, body) };
  } catch (e) {
    return failure(e);
  }
}

export async function addProduct(
  orderNumber: string,
  input: { variantId: string; quantity: number; replaceLineItemId: string | null; configured?: { choiceIds: string[]; quantities: Record<string, number> } },
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: true; from: string | null; to: string; lineId: string | null; warning?: string } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult(`api/orders/${orderNumber}/product`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) }, fetchFn);
    const body = res.body as { ok?: boolean; from?: string | null; to?: string; lineId?: string | null; warning?: string; error?: string; message?: string } | null;
    return res.ok && body?.ok && body.to ? { ok: true, from: body.from ?? null, to: body.to, lineId: body.lineId ?? null, ...(body.warning ? { warning: body.warning } : {}) } : { ok: false, message: problem(res.status, body) };
  } catch (e) {
    return failure(e);
  }
}

// ---- Configurator products: the Size list, then the colour (and other) lists under it, each choice with its price ----

export interface Assignment { id: string; parent: string; parent2: string; raw_price: string }
export interface CatalogChoice { id: string; label: string; optionCode?: string; group: string; kind: 'option' | 'accessory'; assignments: Assignment[] }
export interface CatalogGroup { name: string; optional: boolean; requires: string }
export interface Catalog { groups: CatalogGroup[]; choices: CatalogChoice[]; accessoryMax: number | null }

/** One picker group for the chosen size: only the choices offered on that size, each with its extra price in pence. */
export interface OfferedGroup { name: string; label: string; optional: boolean; requires: string; kind: 'option' | 'accessory'; choices: { id: string; label: string; code: string; cents: number }[] }

/** The size's own number: a size SKU ends with it ("UD-11539-4752793" is size 4752793). */
export const sizeIdOf = (sku: string): string => /-(\d+)$/.exec(String(sku ?? ''))?.[1] ?? '';

const toPennies = (value: string): number | null => {
  if (typeof value !== 'string' || !/^\d+(\.\d{1,2})?$/.test(value)) return null;
  const [pounds, pence = ''] = value.split('.');
  return Number(pounds) * 100 + Number(pence.padEnd(2, '0'));
};

/** The choice's extra price on this size, in pence, or null when it is not offered on it. The same rule as the configurator's price check (which still has the last word). */
export function choicePrice(choice: CatalogChoice, sizeId: string): number | null {
  const all = choice.assignments ?? [];
  const forSize = all.filter((a) => a.parent === sizeId);
  const matches = forSize.length ? forSize : all.filter((a) => a.parent === '0');
  if (matches.length !== 1 || matches[0].parent2 !== '0') return null;
  return toPennies(matches[0].raw_price);
}

const groupLabel = (name: string): string => name.replace(/^Select /, '');

/** The groups to show for a size, in the product's order, keeping only choices offered on that size. */
export function offeredGroups(catalog: Catalog, sizeId: string): OfferedGroup[] {
  const out: OfferedGroup[] = [];
  for (const g of catalog.groups) {
    const choices = catalog.choices
      .filter((c) => c.group === g.name)
      .map((c) => ({ id: c.id, label: c.label, code: (c.optionCode ?? '').trim(), cents: choicePrice(c, sizeId), kind: c.kind }))
      .filter((c): c is { id: string; label: string; code: string; cents: number; kind: 'option' | 'accessory' } => c.cents !== null);
    if (choices.length) out.push({ name: g.name, label: groupLabel(g.name), optional: g.optional, requires: g.requires ?? '', kind: choices[0].kind, choices: choices.map(({ id, label, code, cents }) => ({ id, label, code, cents })) });
  }
  return out;
}

/** What staff have chosen: one choice per option group, and a count for each accessory (0 or missing = none). */
export interface Picks { options: Record<string, string>; accessories: Record<string, number> }

const answered = (g: OfferedGroup, picks: Picks): boolean => (g.kind === 'option' ? Boolean(picks.options[g.name]) : g.choices.some((c) => (picks.accessories[c.id] ?? 0) > 0));

/** A group shows once the group it needs has an answer. */
export function groupVisible(groups: OfferedGroup[], g: OfferedGroup, picks: Picks): boolean {
  if (!g.requires || g.requires === '$model') return true;
  const needed = groups.find((x) => x.name === g.requires);
  return Boolean(needed) && answered(needed as OfferedGroup, picks);
}

/** Required groups still without an answer (their names). */
export function missingGroups(groups: OfferedGroup[], picks: Picks): string[] {
  return groups
    .filter((g) => groupVisible(groups, g, picks) && !g.optional && !answered(g, picks))
    .map((g) => g.label);
}

/** The request body parts, in the product's group order. */
export function picksToRequest(groups: OfferedGroup[], picks: Picks): { choiceIds: string[]; quantities: Record<string, number> } {
  const choiceIds: string[] = [];
  const quantities: Record<string, number> = {};
  for (const g of groups) {
    if (!groupVisible(groups, g, picks)) continue;
    if (g.kind === 'option') {
      const id = picks.options[g.name];
      if (id && g.choices.some((c) => c.id === id)) choiceIds.push(id);
    } else {
      for (const c of g.choices) {
        const n = picks.accessories[c.id] ?? 0;
        if (n > 0) { choiceIds.push(c.id); if (n > 1) quantities[c.id] = n; }
      }
    }
  }
  return { choiceIds, quantities };
}

/** What the options add to one item, in pence, from the choices made. */
export function extrasMinor(groups: OfferedGroup[], picks: Picks): number {
  let sum = 0;
  for (const g of groups) {
    if (!groupVisible(groups, g, picks)) continue;
    if (g.kind === 'option') sum += g.choices.find((c) => c.id === picks.options[g.name])?.cents ?? 0;
    else for (const c of g.choices) sum += c.cents * (picks.accessories[c.id] ?? 0);
  }
  return sum;
}

const money = (minor: number) => `£${(minor / 100).toFixed(2)}`;
/** "A149B : Alpine White Carcase and Front (+£25.00)" for a choice in a list (just the name when it has no option code). */
export const choiceText = (c: { label: string; code?: string; cents: number }): string => `${c.code ? `${c.code} : ` : ''}${c.label} (+${money(c.cents)})`;
export const priceLine = (baseMinor: number, extras: number): string => (extras > 0 ? `${money(baseMinor)} + options ${money(extras)} = ${money(baseMinor + extras)} each` : `${money(baseMinor)} each`);

const REFUSAL: Record<string, string> = {
  missing_required: 'a required choice is missing',
  incompatible_choice: 'a choice does not fit this size',
  too_many_in_group: 'two choices in one group',
  prerequisite_missing: 'a choice needs another choice first',
  duplicate_choice: 'a choice is repeated',
  invalid_quantity: 'a quantity is not allowed',
  unknown_choice: 'a choice is not on this product',
  invalid_choice_data: 'a choice has unreadable data',
  variant_unavailable: 'that size is not for sale (stock is not tracked or it is not in stock)',
  unknown_variant: 'that size is not on the product',
  unsupported_product: 'the product setup is not one the configurator can price',
  product_not_found: 'the product has no option data',
};
export function choicesRefusal(errors: { code: string; group?: string }[]): string {
  const parts = errors.map((e) => `${REFUSAL[e.code] ?? e.code}${e.group ? ` (${e.group})` : ''}`);
  return `The configurator refused these choices: ${parts.join('; ') || 'unknown reason'}. Nothing was added.`;
}

/** The groups and choices of a configurator product. One automatic retry after a few seconds, as the configurator sleeps when idle. */
export async function loadCatalog(productId: string, fetchFn: typeof fetch = fetch, wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))): Promise<{ ok: true; catalog: Catalog } | { ok: false; message: string }> {
  const once = async () => callBackendResult(`api/lines/choices?product=${encodeURIComponent(productId)}`, undefined, fetchFn);
  try {
    let res = await once();
    const code = (res.body as { code?: string; error?: string } | null)?.code ?? (res.body as { error?: string } | null)?.error;
    if (!res.ok && (code === 'unavailable' || code === 'timeout' || code === 'configurator_unavailable')) { await wait(6000); res = await once(); }
    const body = res.body as (Partial<Catalog> & { ok?: boolean; error?: string }) | null;
    if (res.ok && Array.isArray(body?.groups) && Array.isArray(body?.choices)) return { ok: true, catalog: { groups: body!.groups!, choices: body!.choices!, accessoryMax: body!.accessoryMax ?? null } };
    return { ok: false, message: body?.error === 'unsupported_product' ? 'The configurator cannot price this product yet, so its options cannot be chosen here.' : 'The options of this product could not be loaded just now. Try again in a moment.' };
  } catch (e) {
    return failure(e);
  }
}
