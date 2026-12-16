import { useEffect, useState } from 'react';
import LegacyButton from './LegacyButton.jsx';
import { applyProductChange } from '../../extensions/cfs-order-status/src/detailState';
import { applyChange } from '../../extensions/cfs-order-status/src/state';
import { statusById } from '../../extensions/cfs-order-status/src/statuses';
import { addProduct, choiceText, extrasMinor, groupVisible, loadBrands, loadCatalog, loadRangeProducts, loadRanges, MAX_QTY, missingGroups, offeredGroups, picksToRequest, priceLine, productOptionLabel, sizeIdOf } from './productChange';

const CSS = `
.cfs-pick { height: 36px; min-width: 150px; max-width: 280px; border: 1px solid #c9ced6; border-radius: 4px; background: #fff; padding: 0 8px; font: inherit; font-size: 13px; }
.cfs-pick.cfs-pick-wide { min-width: 230px; max-width: 360px; }
.cfs-pick.cfs-pick-qty { min-width: 80px; }
.cfs-pick-line { flex-basis: 100%; font-size: 12.5px; color: #3b4652; }
.cfs-pick-chips { flex-basis: 100%; display: flex; flex-wrap: wrap; gap: 6px; }
.cfs-chip { display: inline-flex; align-items: center; gap: 6px; background: #fff; border: 1px solid #c9ced6; border-radius: 999px; padding: 3px 10px; font-size: 12.5px; }
.cfs-chip button { border: 0; background: none; color: #d00; cursor: pointer; font-size: 13px; padding: 0; }
`;

// A new order line starts at Payment Process (1), as in the old system.
const FIRST_STATUS = 1;
const NEED_ONE = 'Select one existing item to replace, then choose the new product.';

// Add New Product and Replacement, as in the old order page. Tick an item first to replace it, then pick Brand, then Range, then Product,
// then Qty, and press Update. The old item stays on the table greyed out and the new product sits below it. The product is added to the
// Shopify order at its current price; Shopify works out the new total and balance (the customer pays the difference, as on an order edit).
// It draws inside the grey bar next to the two buttons.
// Both buttons swap the one ticked item (as in the old page); with none or several ticked the Brand list shows with the message
// "Select one existing item to replace, then choose the new product." and Update stays grey.
export default function ProductSection({ id, picked, lines, writer, verified, reload, setNotice, mode, onClose }) {
  const [brands, setBrands] = useState(null); // null while loading
  const [brand, setBrand] = useState('');
  const [ranges, setRanges] = useState(null); // null before a brand is chosen or while loading
  const [range, setRange] = useState('');
  const [products, setProducts] = useState(null);
  const [entry, setEntry] = useState(''); // the Product list's pick: a configurator product once (its sizes are in the Size list), any other product one variant at a time
  const [choice, setChoice] = useState(''); // the variant to add
  const [qty, setQty] = useState('');
  const [catalog, setCatalog] = useState(null); // { catalog } | { error } | null while loading, for a configurator product
  const [picks, setPicks] = useState({ options: {}, accessories: {} });
  const [draft, setDraft] = useState({}); // the one Accessories list: { id, qty } before Add
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null); // { tone, text }

  const replacing = picked.length === 1 ? lines.find((l) => l.id === picked[0]) ?? null : null;

  useEffect(() => {
    let live = true;
    loadBrands(id).then((r) => {
      if (!live) return;
      if (r.ok) setBrands(r.items); else { setBrands([]); setMessage({ tone: 'critical', text: r.message }); }
    });
    return () => { live = false; };
  }, [id]);

  async function chooseBrand(value) {
    setBrand(value);
    setRange(''); setRanges(null); setProducts(null); setEntry(''); setChoice(''); setQty(''); setCatalog(null); setPicks({ options: {}, accessories: {} }); setDraft({});
    setMessage(null);
    if (!value) return;
    const r = await loadRanges(id, value);
    if (!r.ok) { setRanges([]); setMessage({ tone: 'critical', text: r.message }); return; }
    setRanges(r.items);
  }

  async function chooseRange(value) {
    setRange(value);
    setProducts(null); setEntry(''); setChoice(''); setQty(''); setCatalog(null); setPicks({ options: {}, accessories: {} }); setDraft({});
    setMessage(null);
    if (!value) return;
    const r = await loadRangeProducts(id, brand, value);
    if (!r.ok) { setProducts([]); setMessage({ tone: 'critical', text: r.message }); return; }
    setProducts(r.items);
    if (r.items.length === 0) setMessage({ tone: 'info', text: 'No products are available in this range.' });
  }

  // One entry for each configurator product (its sizes go in the Size list) and one for each other variant.
  const entries = [];
  for (const p of products ?? []) {
    if (p.configurable) {
      const key = `p:${p.productId}`;
      const found = entries.find((e) => e.key === key);
      if (found) found.variants.push(p);
      else entries.push({ key, configurable: true, productId: p.productId, label: `${(/^\D*-(\d+)-\d+$/.exec(p.sku) ?? [])[1] ?? p.productId} - ${p.productTitle}`, variants: [p] });
    } else entries.push({ key: `v:${p.id}`, configurable: false, label: productOptionLabel(p), variants: [p] });
  }
  const picked1 = entries.find((e) => e.key === entry) ?? null;
  const variant = picked1?.variants.find((v) => v.id === choice) ?? null;
  const groups = catalog?.catalog && variant ? offeredGroups(catalog.catalog, sizeIdOf(variant.sku)) : [];
  const accGroups = groups.filter((g) => g.kind === 'accessory' && groupVisible(groups, g, picks));
  const lacking = picked1?.configurable ? (catalog?.catalog ? missingGroups(groups, picks) : ['options']) : [];
  const extras = picked1?.configurable && catalog?.catalog ? extrasMinor(groups, picks) : 0;

  async function chooseEntry(key) {
    setEntry(key);
    setChoice(''); setQty(''); setCatalog(null); setPicks({ options: {}, accessories: {} }); setDraft({});
    setMessage(null);
    const e = entries.find((x) => x.key === key);
    if (!e) return;
    if (!e.configurable) { setChoice(e.variants[0].id); return; }
    const r = await loadCatalog(e.productId);
    setCatalog(r.ok ? { catalog: r.catalog } : { error: r.message });
    if (!r.ok) setMessage({ tone: 'critical', text: r.message });
  }

  // Accessories share one list like Colour, with a Qty list beside it. Add puts the chosen accessory in the basket of choices below; the cross takes it out.
  function addAccessory() {
    const d = draft;
    if (!d.id) return;
    const max = catalog?.catalog?.accessoryMax ?? 1;
    setPicks((p) => ({ ...p, accessories: { ...p.accessories, [d.id]: Math.min(max, (p.accessories[d.id] ?? 0) + Number(d.qty || 1)) } }));
    setDraft({ id: '', qty: '1' });
  }
  const dropAccessory = (id) => setPicks((p) => { const next = { ...p.accessories }; delete next[id]; return { ...p, accessories: next }; });

  function chooseSize(id) {
    setChoice(id);
    setPicks({ options: {}, accessories: {} }); setDraft({}); // what is offered depends on the size
  }

  const ready = Boolean(replacing) && Boolean(choice) && Boolean(qty) && verified && !busy && lacking.length === 0;

  async function update() {
    const quantity = Number(qty);
    if (!choice || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QTY) { setMessage({ tone: 'critical', text: `Choose a product and a quantity from 1 to ${MAX_QTY}.` }); return; }
    if (!replacing) { setMessage({ tone: 'critical', text: NEED_ONE }); return; }
    setBusy(true);
    setMessage(null);
    const configured = picked1?.configurable ? picksToRequest(groups, picks) : undefined;
    const res = await addProduct(id, { variantId: choice, quantity, replaceLineItemId: replacing.id, ...(configured ? { configured } : {}) });
    if (!res.ok) { setBusy(false); setMessage({ tone: 'critical', text: res.message }); return; }
    // Shopify has the change. Record it; if that fails the product is still on the order.
    const recorded = await writer.write((state, meta) => {
      const changed = applyProductChange(state, { from: res.from, to: res.to, ...meta });
      if (!res.lineId) return changed;
      return applyChange(changed, { scope: 'lines', lineIds: [res.lineId], status: statusById(FIRST_STATUS), actor: meta.actor, allLineIds: [...lines.map((l) => l.id), res.lineId], now: meta.now, entryId: `${meta.entryId}-first` });
    });
    if (recorded) await reload();
    setBusy(false);
    if (recorded) {
      setNotice(res.warning
        ? { tone: 'critical', text: `${res.from ? 'Product replaced' : 'Product added'}: ${res.to}. ${res.warning}` }
        : { tone: 'success', text: `${res.from ? 'Product replaced' : 'Product added'}: ${res.to}. The order total and balance now include it.` });
      if (onClose) onClose();
    } else {
      setMessage({ tone: 'warning', text: `The product was changed on the order, but the history entry was not recorded${writer.lastError.current ? `: ${writer.lastError.current}` : ''}.` });
    }
  }

  return (
    <>
      <style>{CSS}</style>
      <select className="cfs-pick" aria-label="Brand" value={brand} onChange={(e) => chooseBrand(e.target.value)} disabled={brands === null || undefined}>
        <option value="">{brands === null ? 'Loading brands…' : 'Brand'}</option>
        {(brands ?? []).map((b) => <option key={b} value={b}>{b}</option>)}
      </select>
      {brand && ranges !== null && ranges.length > 0 && (
        <select className="cfs-pick" aria-label="Range" value={range} onChange={(e) => chooseRange(e.target.value)}>
          <option value="">Range</option>
          {ranges.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
        </select>
      )}
      {range && products !== null && entries.length > 0 && (
        <select className="cfs-pick cfs-pick-wide" aria-label="Product" value={entry} onChange={(e) => chooseEntry(e.target.value)}>
          <option value="">Product</option>
          {entries.map((e) => <option key={e.key} value={e.key}>{e.label}</option>)}
        </select>
      )}
      {picked1?.configurable && catalog?.catalog && (
        <select className="cfs-pick cfs-pick-wide" aria-label="Size" value={choice} onChange={(e) => chooseSize(e.target.value)}>
          <option value="">Size</option>
          {picked1.variants.map((v) => <option key={v.id} value={v.id}>{v.sizeLabel || v.variantTitle}</option>)}
        </select>
      )}
      {choice && (
        <select className="cfs-pick cfs-pick-qty" aria-label="Quantity" value={qty} onChange={(e) => setQty(e.target.value)}>
          <option value="">Qty.</option>
          {Array.from({ length: MAX_QTY }, (_, i) => <option key={i + 1} value={String(i + 1)}>{i + 1}</option>)}
        </select>
      )}
      {picked1?.configurable && choice && catalog?.catalog && groups.filter((g) => g.kind === 'option' && groupVisible(groups, g, picks)).map((g) => (
        <select key={g.name} className="cfs-pick cfs-pick-wide" aria-label={g.label} value={picks.options[g.name] ?? ''} onChange={(e) => setPicks((p) => ({ ...p, options: { ...p.options, [g.name]: e.target.value } }))}>
          <option value="">{g.label}</option>
          {g.choices.map((c) => <option key={c.id} value={c.id}>{choiceText(c)}</option>)}
        </select>
      ))}
      {picked1?.configurable && choice && catalog?.catalog && accGroups.length > 0 && (
        <>
          <select className="cfs-pick cfs-pick-wide" aria-label="Accessories" value={draft.id ?? ''} onChange={(e) => setDraft((x) => ({ id: e.target.value, qty: x.qty ?? '1' }))}>
            <option value="">Accessories</option>
            {accGroups.map((g) => (
              <optgroup key={g.name} label={g.label}>
                {g.choices.map((c) => <option key={c.id} value={c.id}>{choiceText(c)}</option>)}
              </optgroup>
            ))}
          </select>
          <select className="cfs-pick cfs-pick-qty" aria-label="Accessories quantity" value={draft.qty ?? '1'} onChange={(e) => setDraft((x) => ({ id: x.id ?? '', qty: e.target.value }))}>
            {Array.from({ length: catalog.catalog.accessoryMax ?? 1 }, (_, n) => <option key={n + 1} value={String(n + 1)}>{n + 1}</option>)}
          </select>
          <LegacyButton tone={draft.id ? 'navy' : 'grey'} disabled={!draft.id || undefined} onClick={addAccessory}>Add</LegacyButton>
        </>
      )}
      {picked1?.configurable && catalog?.catalog && groups.some((g) => g.kind === 'accessory' && Object.keys(picks.accessories).some((id) => g.choices.some((c) => c.id === id))) && (
        <div className="cfs-pick-chips">
          {groups.filter((g) => g.kind === 'accessory').flatMap((g) => g.choices.filter((c) => (picks.accessories[c.id] ?? 0) > 0).map((c) => (
            <span key={c.id} className="cfs-chip">{c.code ? `${c.code} : ` : ''}{c.label} x{picks.accessories[c.id]}<button type="button" aria-label={`Remove ${c.label}`} onClick={() => dropAccessory(c.id)}>✖</button></span>
          )))}
        </div>
      )}
      {choice && <LegacyButton tone={ready ? 'navy' : 'grey'} disabled={!ready || undefined} loading={busy || undefined} onClick={update}>Update</LegacyButton>}
      {variant && picked1?.configurable && catalog?.catalog && <div className="cfs-pick-line">{priceLine(variant.priceMinor, extras)}{lacking.length > 0 && ` · Still to choose: ${lacking.join(', ')}`}</div>}
      <div className="cfs-pick-line">
        {!verified && <s-banner tone="warning">Changing products needs a verified Shopify staff sign-in.</s-banner>}
        {message && <s-banner tone={message.tone} dismissible onDismiss={() => setMessage(null)}>{message.text}</s-banner>}
        {brand && ranges !== null && ranges.length === 0 && !message && replacing && 'No ranges are available for this brand.'}
        {!message && !replacing && NEED_ONE}
        {!brand && !message && replacing && `Will replace the ticked item: ${replacing.title}${replacing.variantTitle ? ` (${replacing.variantTitle})` : ''}. Choose the new product.`}
      </div>
    </>
  );
}
