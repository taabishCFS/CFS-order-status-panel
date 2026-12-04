import { useEffect, useState } from 'react';
import LegacyButton from './LegacyButton.jsx';
import { loadProformas, unlinkProforma } from './proforma';
import { draftOf, isSameDraft, loadSupplierInvoices, saveSupplierInvoice } from './supplierInvoice';

const when = (iso) => new Date(iso).toLocaleString('en-GB');

// Supplier invoice details per line (date, number, amount, paid). Collapsed by default, like the legacy screen.
export default function SupplierInvoiceSection({ id, lines, currency, verified }) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(null); // { lineId: SavedInvoice } once loaded
  const [drafts, setDrafts] = useState({});
  const [busy, setBusy] = useState(null); // line id being saved
  const [message, setMessage] = useState(null); // { tone, text }
  const [proformas, setProformas] = useState(null);

  useEffect(() => {
    if (!open || saved) return;
    loadProformas(id).then((r) => { if (r.ok) setProformas(r.data); });
    loadSupplierInvoices(id).then((r) => {
      if (r.ok) setSaved(r.invoices);
      else setMessage({ tone: 'warning', text: `Supplier invoice details could not be loaded: ${r.message}` });
    });
  }, [open]);

  const draftFor = (lineId) => drafts[lineId] ?? draftOf(saved?.[lineId]);
  const change = (lineId, patch) => setDrafts((d) => ({ ...d, [lineId]: { ...draftFor(lineId), ...patch } }));

  async function save(line) {
    setBusy(line.id);
    setMessage(null);
    const res = await saveSupplierInvoice(id, line.id, draftFor(line.id));
    setBusy(null);
    if (!res.ok) { setMessage({ tone: 'critical', text: res.message }); return; }
    setSaved((s) => {
      const next = { ...(s ?? {}) };
      if (res.invoice) next[line.id] = res.invoice;
      else delete next[line.id];
      return next;
    });
    setDrafts((d) => { const { [line.id]: _gone, ...rest } = d; return rest; });
    setMessage({ tone: 'success', text: `Saved for ${line.title}.` });
  }

  return (
    <s-section heading="Supplier Invoice Update">
      <s-stack direction="block" gap="base">
        <LegacyButton tone="navy" onClick={() => setOpen((v) => !v)}>{open ? 'Hide' : 'Show'}</LegacyButton>
        {open && !verified && <s-banner tone="warning">Saving supplier invoice details needs a verified Shopify staff sign-in.</s-banner>}
        {open && message && <s-banner tone={message.tone} dismissible onDismiss={() => setMessage(null)}>{message.text}</s-banner>}
        {open && !saved && !message && <s-text>Loading…</s-text>}
        {open && proformas && proformas.length > 0 && (
          <s-box padding="small" border="base" borderRadius="base">
            <s-stack direction="block" gap="small-300">
              <s-text type="strong">Supplier proforma invoices</s-text>
              {proformas.map((f) => (
                <s-stack key={f.id} direction="inline" gap="small" alignItems="center">
                  {f.url ? <s-link href={f.url} target="_blank">📎 {f.filename}</s-link> : <s-text>📎 {f.filename} (processing…)</s-text>}
                  <s-text color="subdued">
                    {f.links.some((l) => !l.lineId) ? 'whole order' : f.links.map((l) => { const t = lines.find((x) => x.id === l.lineId); return t ? t.title : 'a line'; }).join(', ')} · {f.uploadedByName} · {when(f.createdAt)}
                  </s-text>
                  {verified && f.links.map((l) => (
                    <LegacyButton tone="red" key={l.id} onClick={async () => { const r = await unlinkProforma(id, l.id); if (r.ok) setProformas((list) => list.map((x) => (x.id === f.id ? { ...x, links: x.links.filter((k) => k.id !== l.id) } : x)).filter((x) => x.links.length)); else setMessage({ tone: 'critical', text: r.message }); }}>Remove{f.links.length > 1 ? ' one' : ''}</LegacyButton>
                  ))}
                </s-stack>
              ))}
            </s-stack>
          </s-box>
        )}
        {open && saved && lines.map((line) => {
          const draft = draftFor(line.id);
          const record = saved[line.id];
          const unchanged = isSameDraft(draft, draftOf(record));
          return (
            <s-box key={line.id} padding="small" border="base" borderRadius="base">
              <s-stack direction="block" gap="small">
                <s-text type="strong">{line.title}{line.variantTitle ? ` (${line.variantTitle})` : ''}</s-text>
                <s-stack direction="inline" gap="base" alignItems="end">
                  <s-date-field label="Invoice date" value={draft.invoiceDate} onChange={(e) => change(line.id, { invoiceDate: e.currentTarget.value })} />
                  <s-text-field label="Invoice number" value={draft.invoiceNumber} onInput={(e) => change(line.id, { invoiceNumber: e.currentTarget.value })} />
                  <s-text-field label={`Amount (${currency})`} value={draft.amount} onInput={(e) => change(line.id, { amount: e.currentTarget.value })} />
                  <s-checkbox label="Paid" checked={draft.paid} onChange={(e) => change(line.id, { paid: e.currentTarget.checked })} />
                  <LegacyButton tone="navy" disabled={!verified || unchanged || busy !== null || undefined} loading={busy === line.id || undefined} onClick={() => save(line)}>Save</LegacyButton>
                </s-stack>
                {record && <s-text color="subdued">Last saved by {record.updatedByName ?? 'staff'} on {when(record.updatedAt)}</s-text>}
              </s-stack>
            </s-box>
          );
        })}
      </s-stack>
    </s-section>
  );
}
