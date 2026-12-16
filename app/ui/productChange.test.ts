import { describe, expect, it, vi } from 'vitest';
import { addProduct, choiceLabel, choiceText, choicesRefusal, extrasMinor, groupVisible, loadBrands, loadCatalog, loadRangeProducts, loadRanges, missingGroups, offeredGroups, picksToRequest, priceLine, productOptionLabel, quantityOf, searchProducts, sizeIdOf } from './productChange';

const reply = (status: number, body: unknown) => vi.fn(async () => ({ ok: status < 300, status, json: async () => body })) as unknown as typeof fetch;

describe('choiceLabel', () => {
  it('shows product, option, SKU and price, leaving out Default Title', () => {
    expect(choiceLabel({ id: 'v', productTitle: 'Oslo Sideboard', variantTitle: 'Oak', sku: 'HN-OSL', priceMinor: 11999 })).toBe('Oslo Sideboard (Oak) · HN-OSL · £119.99');
    expect(choiceLabel({ id: 'v', productTitle: 'Bergen Table', variantTitle: 'Default Title', sku: '', priceMinor: 5000 })).toBe('Bergen Table · £50.00');
  });
});

describe('quantityOf', () => {
  it('accepts whole numbers from 1 to 24 only', () => {
    expect(quantityOf(' 3 ')).toBe(3);
    expect(quantityOf('24')).toBe(24);
    for (const bad of ['', '0', '25', '1.5', 'two']) expect(quantityOf(bad)).toBeNull();
  });
});

describe('searchProducts', () => {
  it('returns the products found', async () => {
    const f = reply(200, { products: [{ id: 'v', productTitle: 'Oslo', variantTitle: 'Oak', sku: '', priceMinor: 100 }] });
    const r = await searchProducts('5', 'os lo', f);
    expect(r).toMatchObject({ ok: true });
    expect((f as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]).toContain('api/orders/5/product?q=os%20lo');
  });
  it('says so when Shopify cannot be read', async () => {
    expect(await searchProducts('5', 'x', reply(502, { error: 'shopify_unavailable' }))).toEqual({ ok: false, message: 'Shopify could not be read just now. Try again shortly.' });
  });
});

describe('addProduct', () => {
  it('posts the product and returns the history text', async () => {
    const f = reply(200, { ok: true, from: 'Old x 1 = £1.00', to: 'New x 2 = £4.00', lineId: 'gid://shopify/LineItem/77' });
    expect(await addProduct('5', { variantId: 'gid://shopify/ProductVariant/9', quantity: 2, replaceLineItemId: null }, f)).toEqual({ ok: true, from: 'Old x 1 = £1.00', to: 'New x 2 = £4.00', lineId: 'gid://shopify/LineItem/77' });
    const init = (f as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1];
    expect(JSON.parse(init.body)).toEqual({ variantId: 'gid://shopify/ProductVariant/9', quantity: 2, replaceLineItemId: null });
  });
  it('explains a refusal in plain words', async () => {
    expect(await addProduct('5', { variantId: 'v', quantity: 1, replaceLineItemId: null }, reply(403, { error: 'staff_not_verified' }))).toEqual({ ok: false, message: 'Only a verified staff member can change the products on an order.' });
    expect(await addProduct('5', { variantId: 'v', quantity: 1, replaceLineItemId: null }, reply(422, { error: 'shopify_rejected', message: 'Variant not found' }))).toEqual({ ok: false, message: 'Shopify did not accept the change: Variant not found' });
  });
});

describe('brand, range and product lists', () => {
  it('loads brands, ranges and products from the right addresses', async () => {
    const f1 = reply(200, { brands: ['Actona', 'Bentley'] });
    expect(await loadBrands('5', f1)).toEqual({ ok: true, items: ['Actona', 'Bentley'] });
    expect((f1 as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]).toContain('api/orders/5/product?brands=1');
    const f2 = reply(200, { ranges: [{ id: 'gid://shopify/Collection/1', title: 'A Line' }] });
    expect(await loadRanges('5', 'Act ona', f2)).toEqual({ ok: true, items: [{ id: 'gid://shopify/Collection/1', title: 'A Line' }] });
    expect((f2 as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]).toContain('product?brand=Act%20ona');
    const f3 = reply(200, { products: [] });
    expect(await loadRangeProducts('5', 'Actona', 'gid://shopify/Collection/1', f3)).toEqual({ ok: true, items: [] });
    expect((f3 as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]).toContain('brand=Actona&range=gid%3A%2F%2Fshopify%2FCollection%2F1');
  });
  it('says so when Shopify cannot be read', async () => {
    expect(await loadBrands('5', reply(502, { error: 'shopify_unavailable' }))).toEqual({ ok: false, message: 'Shopify could not be read just now. Try again shortly.' });
  });
  it('labels a product with its code first and leaves out Default Title', () => {
    expect(productOptionLabel({ id: 'v', productTitle: 'A Line White Oak', variantTitle: 'Default Title', sku: '626881', priceMinor: 100 })).toBe('626881 - A Line White Oak');
    expect(productOptionLabel({ id: 'v', productTitle: 'Bed', variantTitle: 'King', sku: '', priceMinor: 100 })).toBe('Bed (King)');
  });
});

describe('a configurator product in the picker', () => {
  const a = (id: string, parent: string, price: string) => ({ id, parent, parent2: '0', raw_price: price });
  const catalog = {
    groups: [{ name: 'Select Colour', optional: false, requires: '' }, { name: 'Handles', optional: true, requires: 'Select Colour' }, { name: 'Lights', optional: true, requires: '' }],
    choices: [
      { id: 'W', label: 'Alpine White', optionCode: 'A149B', group: 'Select Colour', kind: 'option' as const, assignments: [a('1', '0', '0.00')] },
      { id: 'G', label: 'Silk Grey', group: 'Select Colour', kind: 'option' as const, assignments: [a('2', '4752793', '25.00')] }, // only this size
      { id: 'H', label: 'Chrome', group: 'Handles', kind: 'option' as const, assignments: [a('3', '0', '10.50')] },
      { id: 'L', label: 'LED', group: 'Lights', kind: 'accessory' as const, assignments: [a('4', '0', '30.00'), a('5', '4752793', '35.00')] },
    ],
    accessoryMax: 3,
  };
  it('takes the size number from the SKU', () => {
    expect(sizeIdOf('UD-11539-4752793')).toBe('4752793');
    expect(sizeIdOf('CFS-TYPE-70426-4748451')).toBe('4748451');
    expect(sizeIdOf('plain')).toBe('');
  });
  it('shows only the choices offered on the size, with that size\'s price (a size price beats the all-sizes price)', () => {
    const onThis = offeredGroups(catalog, '4752793');
    expect(onThis.map((g) => [g.label, g.choices.map((c) => [c.id, c.cents])])).toEqual([['Colour', [['W', 0], ['G', 2500]]], ['Handles', [['H', 1050]]], ['Lights', [['L', 3500]]]]);
    expect(onThis[0].choices[0]).toMatchObject({ code: 'A149B', label: 'Alpine White' });
    expect(offeredGroups(catalog, '999').find((g) => g.name === 'Lights')?.choices[0].cents).toBe(3000);
    expect(offeredGroups(catalog, '999')[0].choices.map((c) => c.id)).toEqual(['W']);
  });
  it('puts the price beside each choice', () => {
    expect(choiceText({ label: 'Silk Grey', cents: 2500 })).toBe('Silk Grey (+£25.00)');
    expect(choiceText({ label: 'Alpine White', cents: 0 })).toBe('Alpine White (+£0.00)');
    expect(choiceText({ code: 'A149B', label: 'Alpine White Carcase and Front', cents: 2500 })).toBe('A149B : Alpine White Carcase and Front (+£25.00)');
  });
  it('waits for the group a group needs, and asks for required groups', () => {
    const groups = offeredGroups(catalog, '4752793');
    const none = { options: {}, accessories: {} };
    expect(groupVisible(groups, groups[1], none)).toBe(false);
    expect(groupVisible(groups, groups[1], { options: { 'Select Colour': 'W' }, accessories: {} })).toBe(true);
    expect(missingGroups(groups, none)).toEqual(['Colour']);
    expect(missingGroups(groups, { options: { 'Select Colour': 'W' }, accessories: {} })).toEqual([]);
  });
  it('builds the request in group order with accessory counts, and adds up the extras', () => {
    const groups = offeredGroups(catalog, '4752793');
    const picks = { options: { 'Select Colour': 'G', Handles: 'H' }, accessories: { L: 2 } };
    expect(picksToRequest(groups, picks)).toEqual({ choiceIds: ['G', 'H', 'L'], quantities: { L: 2 } });
    expect(extrasMinor(groups, picks)).toBe(2500 + 1050 + 7000);
    // a Handles pick is dropped if the colour it needs is cleared
    expect(picksToRequest(groups, { options: { Handles: 'H' }, accessories: {} }).choiceIds).toEqual([]);
    expect(priceLine(27719, 2500)).toBe('£277.19 + options £25.00 = £302.19 each');
    expect(priceLine(27719, 0)).toBe('£277.19 each');
  });
  it('explains the configurator\'s refusal in words', () => {
    expect(choicesRefusal([{ code: 'missing_required', group: 'Colour' }])).toContain('a required choice is missing (Colour)');
  });
  it('loads the choices, trying once more when the configurator is asleep', async () => {
    const answer = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body });
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(answer(502, { error: 'configurator_unavailable', code: 'unavailable' }))
      .mockResolvedValueOnce(answer(200, { ok: true, groups: catalog.groups, choices: catalog.choices, accessoryMax: 3 }));
    const r = await loadCatalog('11539', fetchFn as unknown as typeof fetch, async () => undefined);
    expect(r.ok).toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
});
