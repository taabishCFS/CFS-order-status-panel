import { useEffect, useState } from 'react';
import LegacyButton from './LegacyButton.jsx';
import PhotoPicker from './PhotoPicker.jsx';
import { uploadPhotos } from './ticketPhotos';
import { DAMAGED_BY, REASON_TYPES, TYPES, createReplacementOrder, loadReplacementDraft } from './replacement';

// Create replacement order, like the old replacementProduct page: tick the items (one brand), the supplier expected date, the reason, the type and who damaged them.
// The new order is a real order for the same customer with those items at no charge; the ticked originals become Completed; one Service Issue row per item.
export default function ReplacementOrderForm({ orderNumber, ticketId, verified, onCreated, onCancel }) {
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState({}); // lineId -> qty
  const [photos, setPhotos] = useState([]);
  const [emailSupplier, setEmailSupplier] = useState(true);
  const [form, setForm] = useState({ reason: '', type: '', reasonType: '', damagedBy: '', expectedDate: '' });

  useEffect(() => {
    let live = true;
    setDraft(null);
    setPicked({});
    loadReplacementDraft(orderNumber).then((r) => { if (!live) return; if (r.ok) setDraft(r.data); else { setError(r.message); setDraft({ lines: [], replacementName: '', order: { name: '' } }); } });
    return () => { live = false; };
  }, [orderNumber]);

  const set = (k) => (e) => { const v = e.currentTarget.value; setForm((f) => ({ ...f, [k]: v })); };
  const chosen = draft ? draft.lines.filter((l) => picked[l.lineId]) : [];
  const brand = chosen[0]?.brand ?? null;
  const toggle = (l) => setPicked((p) => { const n = { ...p }; if (n[l.lineId]) delete n[l.lineId]; else n[l.lineId] = l.quantity; return n; });
  const noDamager = form.reasonType === 'item_missing_in_warehouse';

  async function submit() {
    setBusy(true);
    setError(null);
    const up = await uploadPhotos(photos, `/api/orders/${orderNumber}/replacement`);
    if (!up.ok) { setBusy(false); setError(up.message); return; }
    const res = await createReplacementOrder(orderNumber, { lineIds: chosen.map((l) => l.lineId), quantities: picked, ...form, damagedBy: noDamager ? '' : form.damagedBy, photos: up.photos, emailSupplier, ...(ticketId ? { ticketId } : {}) });
    setBusy(false);
    if (!res.ok) { setError(res.message); return; }
    onCreated(res.data);
  }

  return (
    <div style={{ border: '1px solid #c9ced6', borderRadius: 8, padding: 14, display: 'grid', gap: 12, background: '#fff' }}>
      <strong>Create replacement order{draft?.order?.name ? ` for ${draft.order.name}` : ''}</strong>
      {draft === null && <s-text color="subdued">Loading...</s-text>}
      {draft && draft.lines.length === 0 && !error && <s-text color="subdued">No items on this order can be replaced.</s-text>}
      {draft && draft.lines.length > 0 && (
        <>
          <s-text color="subdued">It creates a new order {draft.replacementName} for the same customer and address with the ticked items at no charge, sets the ticked items of this order to Completed and adds a Service Issue Report row for each. The customer is not emailed; the supplier is emailed the order form unless you untick it below. Tick items of one brand only.</s-text>
          <div style={{ display: 'grid', gap: 6 }}>
            {draft.lines.map((l) => {
              const off = brand !== null && l.brand !== brand && !picked[l.lineId];
              return (
                <label key={l.lineId} style={{ display: 'grid', gridTemplateColumns: '24px minmax(0, 1fr) 90px', gap: 8, alignItems: 'center', opacity: off ? 0.45 : 1 }}>
                  <input type="checkbox" checked={Boolean(picked[l.lineId])} disabled={off} onChange={() => toggle(l)} />
                  <span style={{ overflowWrap: 'anywhere' }}>{l.title}{l.variantTitle ? ` (${l.variantTitle})` : ''} <span style={{ color: '#52606d', fontSize: 12 }}>{l.brand}{l.sku ? ` · ${l.sku}` : ''}</span></span>
                  {picked[l.lineId] ? (
                    <select aria-label="Quantity" value={picked[l.lineId]} onChange={(e) => setPicked((p) => ({ ...p, [l.lineId]: Number(e.target.value) }))}>
                      {Array.from({ length: l.quantity }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  ) : <span style={{ color: '#52606d' }}>Qty {l.quantity}</span>}
                </label>
              );
            })}
          </div>
          <div><label style={{ display: 'grid', gap: 4, fontSize: 14 }}>Supplier expected date *<input type="date" value={form.expectedDate} onChange={set('expectedDate')} style={{ maxWidth: 220 }} /></label></div>
          <s-text-area label="Reason *" rows="3" value={form.reason} onInput={set('reason')} />
          <s-select label="Replacement type *" value={form.type} onChange={set('type')}>
            <s-option value="">Select type</s-option>
            {TYPES.map((t) => <s-option key={t.value} value={t.value}>{t.label}</s-option>)}
          </s-select>
          <s-select label="Reason type *" value={form.reasonType} onChange={set('reasonType')}>
            <s-option value="">Select reason</s-option>
            {REASON_TYPES.map((t) => <s-option key={t.value} value={t.value}>{t.label}</s-option>)}
          </s-select>
          <PhotoPicker files={photos} onChange={setPhotos} required label="Photos of the damage or fault" />
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}><input type="checkbox" checked={emailSupplier} onChange={(e) => setEmailSupplier(e.target.checked)} />Email the supplier the order form for the replacement</label>
          {form.reasonType && !noDamager && (
            <s-select label="Damaged / error by" value={form.damagedBy} onChange={set('damagedBy')}>
              <s-option value="">Select</s-option>
              {DAMAGED_BY.map((t) => <s-option key={t.value} value={t.value}>{t.label}</s-option>)}
            </s-select>
          )}
        </>
      )}
      {error && <s-banner tone="critical">{error}</s-banner>}
      <div style={{ display: 'flex', gap: 8 }}>
        {draft && draft.lines.length > 0 && <LegacyButton tone="navy" onClick={submit} loading={busy || undefined} disabled={!verified || chosen.length === 0 || !form.expectedDate || !form.reason.trim() || !form.type || !form.reasonType || photos.length === 0 || undefined}>Submit replacement order</LegacyButton>}
        <LegacyButton tone="grey" onClick={onCancel}>Cancel</LegacyButton>
      </div>
    </div>
  );
}
