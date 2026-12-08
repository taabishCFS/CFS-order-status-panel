import { useEffect, useState } from 'react';
import LegacyButton from './LegacyButton.jsx';
import { applyProductChange } from '../../extensions/cfs-order-status/src/detailState';
import { applyChange } from '../../extensions/cfs-order-status/src/state';
import { statusById } from '../../extensions/cfs-order-status/src/statuses';
import { addProduct, loadBrands, loadRangeProducts, loadRanges, MAX_QTY, productOptionLabel } from './productChange';

const CSS = `
.cfs-pick { height: 36px; min-width: 150px; max-width: 280px; border: 1px solid #c9ced6; border-radius: 4px; background: #fff; padding: 0 8px; font: inherit; font-size: 13px; }
.cfs-pick.cfs-pick-wide { min-width: 230px; max-width: 360px; }
.cfs-pick.cfs-pick-qty { min-width: 80px; }
.cfs-pick-line { flex-basis: 100%; font-size: 12.5px; color: #3b4652; }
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
  const [choice, setChoice] = useState('');
  const [qty, setQty] = useState('');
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
    setRange(''); setRanges(null); setProducts(null); setChoice(''); setQty('');
    setMessage(null);
    if (!value) return;
    const r = await loadRanges(id, value);
    if (!r.ok) { setRanges([]); setMessage({ tone: 'critical', text: r.message }); return; }
    setRanges(r.items);
  }

  async function chooseRange(value) {
    setRange(value);
    setProducts(null); setChoice(''); setQty('');
    setMessage(null);
    if (!value) return;
    const r = await loadRangeProducts(id, brand, value);
    if (!r.ok) { setProducts([]); setMessage({ tone: 'critical', text: r.message }); return; }
    setProducts(r.items);
    if (r.items.length === 0) setMessage({ tone: 'info', text: 'No products are available in this range.' });
  }

  const ready = Boolean(replacing) && Boolean(choice) && Boolean(qty) && verified && !busy;

  async function update() {
    const quantity = Number(qty);
    if (!choice || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QTY) { setMessage({ tone: 'critical', text: `Choose a product and a quantity from 1 to ${MAX_QTY}.` }); return; }
    if (!replacing) { setMessage({ tone: 'critical', text: NEED_ONE }); return; }
    setBusy(true);
    setMessage(null);
    const res = await addProduct(id, { variantId: choice, quantity, replaceLineItemId: replacing.id });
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
      setNotice({ tone: 'success', text: `${res.from ? 'Product replaced' : 'Product added'}: ${res.to}. The order total and balance now include it.` });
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
      {range && products !== null && products.length > 0 && (
        <select className="cfs-pick cfs-pick-wide" aria-label="Product" value={choice} onChange={(e) => setChoice(e.target.value)}>
          <option value="">Product</option>
          {products.map((c) => <option key={c.id} value={c.id}>{productOptionLabel(c)}</option>)}
        </select>
      )}
      {choice && (
        <select className="cfs-pick cfs-pick-qty" aria-label="Quantity" value={qty} onChange={(e) => setQty(e.target.value)}>
          <option value="">Qty.</option>
          {Array.from({ length: MAX_QTY }, (_, i) => <option key={i + 1} value={String(i + 1)}>{i + 1}</option>)}
        </select>
      )}
      {choice && <LegacyButton tone={ready ? 'navy' : 'grey'} disabled={!ready || undefined} loading={busy || undefined} onClick={update}>Update</LegacyButton>}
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
