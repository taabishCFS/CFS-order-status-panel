import LegacyButton from './LegacyButton.jsx';
import { useCallback, useEffect, useState } from 'react';
import { addDamage, loadOrderDamage } from './damageItems';

// Damage Items (the old order page's box): pick the damaged item, how many, why, and a photo. The photos are listed on Damage Item(s).
export default function DamageSection({ id, lines, verified }) {
  const [items, setItems] = useState(null);
  const [message, setMessage] = useState(null); // { tone, text }
  const [form, setForm] = useState({ lineId: '', qty: '', reason: '' });
  const [file, setFile] = useState(null);
  const [pickerKey, setPickerKey] = useState(0); // remounts the drop zone to clear it
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await loadOrderDamage(id);
    if (r.ok) setItems(r.data);
    else setMessage({ tone: 'warning', text: `Damage photos could not be loaded: ${r.message}` });
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const line = lines.find((l) => l.id === form.lineId);
  const qtys = line ? Array.from({ length: Math.max(1, line.quantity) }, (_, i) => String(i + 1)) : [];

  async function add() {
    if (!form.lineId) { setMessage({ tone: 'critical', text: 'Pick the damaged item.' }); return; }
    if (!form.qty) { setMessage({ tone: 'critical', text: 'Pick how many are damaged.' }); return; }
    if (!file) { setMessage({ tone: 'critical', text: 'Pick a photo of the damage.' }); return; }
    setBusy(true);
    setMessage(null);
    const r = await addDamage(id, { lineId: form.lineId, qty: Number(form.qty), reason: form.reason }, file);
    setBusy(false);
    if (!r.ok) { setMessage({ tone: 'critical', text: r.message }); return; }
    setMessage({ tone: 'success', text: `Damage photo added for ${r.data.title}.` });
    setForm({ lineId: '', qty: '', reason: '' });
    setFile(null);
    setPickerKey((k) => k + 1);
    load();
  }

  return (
    <s-section heading="Damage Items">
      <s-stack direction="block" gap="base">
        {!verified && <s-banner tone="warning">Adding damage photos needs a verified Shopify staff sign-in.</s-banner>}
        {message && <s-banner tone={message.tone} dismissible onDismiss={() => setMessage(null)}>{message.text}</s-banner>}
        <s-grid gridTemplateColumns="repeat(auto-fit, minmax(min(100%, 200px), 1fr))" gap="base">
          <s-select label="Damaged item" value={form.lineId} onChange={(e) => { const lineId = e.currentTarget.value; setForm((f) => ({ ...f, lineId, qty: '' })); }}>
            <s-option value="">-- Select Item --</s-option>
            {lines.map((l) => <s-option key={l.id} value={l.id}>{l.variantTitle ? `${l.title} (${l.variantTitle})` : l.title}</s-option>)}
          </s-select>
          <s-select label="Qty" value={form.qty} disabled={!line || undefined} onChange={(e) => { const qty = e.currentTarget.value; setForm((f) => ({ ...f, qty })); }}>
            <s-option value="">Qty</s-option>
            {qtys.map((q) => <s-option key={q} value={q}>{q}</s-option>)}
          </s-select>
        </s-grid>
        <s-text-area label="Reason / notes" value={form.reason} onInput={(e) => { const reason = e.currentTarget.value; setForm((f) => ({ ...f, reason })); }} />
        <s-drop-zone key={pickerKey} label="Damage photo" accept="image/*" onChange={(e) => setFile(e.currentTarget.files?.[0] ?? null)} />
        {file && <s-text color="subdued">{`Picked: ${file.name}`}</s-text>}
        <s-stack direction="inline" gap="base">
          <LegacyButton tone="navy" loading={busy || undefined} disabled={!verified || undefined} onClick={add}>Add</LegacyButton>
          <LegacyButton tone="grey" href="/damage-items">All damage items</LegacyButton>
        </s-stack>
        {items && items.length > 0 && (
          <s-stack direction="inline" gap="base">
            {items.map((d) => (
              <s-stack key={d.id} direction="block" gap="small-300">
                {d.url ? (
                  <s-link href={d.url} target="_blank"><s-thumbnail src={d.url} alt={`Damage photo of ${d.title}`} size="large" /></s-link>
                ) : <s-text color="subdued">Processing…</s-text>}
                <s-text color="subdued">{`${d.qty} × ${d.title.slice(0, 30)}`}</s-text>
                <s-text color="subdued">{`${d.addedBy}, ${new Date(d.createdAt).toLocaleDateString('en-GB')}`}</s-text>
              </s-stack>
            ))}
          </s-stack>
        )}
      </s-stack>
    </s-section>
  );
}
