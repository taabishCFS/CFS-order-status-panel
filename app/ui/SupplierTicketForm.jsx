import { useEffect, useState } from 'react';
import LegacyButton from './LegacyButton.jsx';
import PhotoPicker from './PhotoPicker.jsx';
import { createSupplierTicket, loadSupplierDraft } from './support';
import { uploadPhotos } from './ticketPhotos';

// The Create supplier ticket form: pick the brand, check the supplier's address and the message, send. The supplier ticket is linked to the customer ticket.
export default function SupplierTicketForm({ ticketId, verified, onCreated, onCancel }) {
  const [draft, setDraft] = useState(null);
  const [form, setForm] = useState({ brand: '', to: '', cc: '', subject: '', bodyText: '' });
  const [photos, setPhotos] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let live = true;
    loadSupplierDraft(ticketId).then((r) => {
      if (!live) return;
      if (!r.ok) { setError(r.message); setDraft({ brands: [] }); return; }
      setDraft(r.data);
      const first = r.data.brands[0];
      if (first) setForm({ brand: first.brand, to: first.email, cc: first.cc, subject: first.subject, bodyText: first.bodyText });
    });
    return () => { live = false; };
  }, [ticketId]);

  const pick = (brand) => {
    const b = draft.brands.find((x) => x.brand === brand);
    setForm(b ? { brand, to: b.email, cc: b.cc, subject: b.subject, bodyText: b.bodyText } : { brand: '', to: '', cc: '', subject: '', bodyText: '' });
  };
  const set = (k) => (e) => { const v = e.currentTarget.value; setForm((f) => ({ ...f, [k]: v })); };

  async function send() {
    setBusy(true);
    setError(null);
    const up = await uploadPhotos(photos, `/api/support-tickets/${encodeURIComponent(ticketId)}`);
    if (!up.ok) { setBusy(false); setError(up.message); return; }
    const res = await createSupplierTicket(ticketId, { ...form, photos: up.photos });
    setBusy(false);
    if (!res.ok) { setError(res.message); return; }
    onCreated(res.body);
  }

  return (
    <div style={{ border: '1px solid #c9ced6', borderRadius: 8, padding: 14, display: 'grid', gap: 12, background: '#fff' }}>
      <strong>Create supplier ticket</strong>
      {draft === null && <s-text color="subdued">Loading...</s-text>}
      {draft && draft.brands.length === 0 && !error && <s-text color="subdued">This ticket has no linked order with a brand yet. Link the order first, or type the supplier's address below.</s-text>}
      {draft && (
        <>
          {draft.brands.length > 0 && (
            <s-select label="Brand" value={form.brand} onChange={(e) => pick(e.currentTarget.value)}>
              {draft.brands.map((b) => <s-option key={b.brand} value={b.brand}>{b.brand}</s-option>)}
            </s-select>
          )}
          <s-text-field label="Supplier email" value={form.to} onInput={set('to')} details={form.brand && !form.to ? `No email saved for ${form.brand} on the Suppliers page: type one.` : undefined} />
          <s-text-field label="Copy to (optional)" value={form.cc} onInput={set('cc')} />
          <s-text-field label="Subject" value={form.subject} onInput={set('subject')} />
          <s-text-area label="Message" rows="9" value={form.bodyText} onInput={set('bodyText')} />
          <PhotoPicker files={photos} onChange={setPhotos} required label="Photos for the supplier" />
          <s-text color="subdued">The photo links are added to the email. The subject gets "[Supplier ticket #n]" added, so the supplier's reply finds this ticket once the mailbox is connected. Until email is out of test mode, the message is only sent to the test allow-list.</s-text>
          {error && <s-banner tone="critical">{error}</s-banner>}
          <div style={{ display: 'flex', gap: 8 }}>
            <LegacyButton tone="navy" onClick={send} loading={busy || undefined} disabled={!verified || !form.to.trim() || !form.bodyText.trim() || photos.length === 0 || undefined}>Send to supplier</LegacyButton>
            <LegacyButton tone="grey" onClick={onCancel}>Cancel</LegacyButton>
          </div>
        </>
      )}
    </div>
  );
}
