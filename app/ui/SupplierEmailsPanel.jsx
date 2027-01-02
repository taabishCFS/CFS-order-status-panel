import { useEffect, useState } from 'react';
import LegacyButton from './LegacyButton.jsx';
import TidyTable from './TidyTable.jsx';
import { loadEmailSettings, saveEmailSettings } from './supplierEmails';

const input = { font: 'inherit', padding: '4px 6px', border: '1px solid #c9d1d9', borderRadius: 4, maxWidth: '100%', boxSizing: 'border-box' };
const KIND = { price: 'Price reminder', data: 'Data reminder', missing_extra: 'Missing/extra products' };
const fmt = (iso) => new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
const FIELDS = [
  ['reminderSubject', 'Reminder subject', 1],
  ['reminderBody', 'Reminder email', 7],
  ['missingSubject', 'Missing/extra products subject', 1],
  ['missingBody', 'Missing/extra products email', 7],
];

/** The Supplier emails section: one switch for the reminders, the unanswered flag with its admin email, and the missing/extra products email. */
export default function SupplierEmailsPanel({ can }) {
  const [data, setData] = useState(null);
  const [on, setOn] = useState(false);
  const [flagDays, setFlagDays] = useState('30');
  const [adminTo, setAdminTo] = useState('');
  const [texts, setTexts] = useState(null);
  const [busy, setBusy] = useState(null);
  const [notes, setNotes] = useState({}); // one message per button, shown where it was pressed
  const note = (key, tone, text) => setNotes((n) => ({ ...n, [key]: text ? { tone, text } : null }));
  const apply = (d) => { setData(d); setOn(d.on); setFlagDays(String(d.flagDays)); setAdminTo(d.adminTo.join(', ')); setTexts(d.texts); };
  async function reload() { const r = await loadEmailSettings(); if (r.ok) apply(r.data); else note('load', 'critical', r.message); }
  useEffect(() => { reload(); }, []);

  async function save(key, payload, done) {
    setBusy(key);
    note(key, null);
    const r = await saveEmailSettings(payload);
    setBusy(null);
    if (!r.ok) { note(key, 'critical', r.message); return; }
    note(key, 'success', done);
    await reload();
  }
  const Note = ({ k }) => (notes[k] ? <s-banner tone={notes[k].tone} dismissible onDismiss={() => note(k, null, null)}>{notes[k].text}</s-banner> : null);

  if (!data || !texts) return <s-section heading="Supplier emails"><Note k="load" /><s-text>Loading…</s-text></s-section>;
  return (
    <s-section heading="Supplier emails">
      <s-stack gap="base">
        <p className="sm-note">One switch for all three: price and data reminders to the supplier when they fall due (sent once per due date), a flag and an email to the admins when a reminder is still unanswered, and an email listing the products that did not match after a stock list is applied automatically. While a supplier test address is saved on the Settings page, every one of these goes there instead of the supplier. Off until you switch it on.</p>
        <div className="sm-tools">
          <label><input type="checkbox" checked={on} disabled={!can} onChange={(e) => setOn(e.target.checked)} /> Send supplier emails</label>
          <label>Flag an unanswered reminder after (days)
            <input style={{ ...input, width: 80 }} type="number" min="1" max="365" value={flagDays} disabled={!can} onChange={(e) => setFlagDays(e.target.value)} />
          </label>
          <label>Email the admins at
            <input style={{ ...input, width: 300 }} type="text" value={adminTo} placeholder="name@example.com, other@example.com" disabled={!can} onChange={(e) => setAdminTo(e.target.value)} />
          </label>
          <LegacyButton tone="navy" disabled={!can || busy !== null || undefined} loading={busy === 'main' || undefined} onClick={() => save('main', { on, flagDays, adminTo }, on ? 'Saved. Supplier emails are on.' : 'Saved. Supplier emails are off.')}>Save</LegacyButton>
        </div>
        <Note k="main" />
        <details>
          <summary>Wording of the emails (draft, change it as you like)</summary>
          <p className="sm-note">Slots filled in when sent: {'{supplier}'}, {'{what}'} (price list or product data), {'{date}'} (the last date we have), {'{company}'} (the company name from Settings), and {'{list}'} in the missing/extra email. Leave a box empty to go back to the draft.</p>
          <s-stack gap="small-200">
            {FIELDS.map(([k, label, rows]) => (
              <label key={k} style={{ display: 'grid', gap: 2 }}>{label}
                {rows === 1
                  ? <input style={input} type="text" value={texts[k]} disabled={!can} onChange={(e) => setTexts({ ...texts, [k]: e.target.value })} />
                  : <textarea style={input} rows={rows} value={texts[k]} disabled={!can} onChange={(e) => setTexts({ ...texts, [k]: e.target.value })} />}
              </label>
            ))}
            <div><LegacyButton tone="navy" disabled={!can || busy !== null || undefined} loading={busy === 'texts' || undefined} onClick={() => save('texts', { texts }, 'Saved. The new wording is used from the next email.')}>Save wording</LegacyButton></div>
            <Note k="texts" />
          </s-stack>
        </details>
        <b>Latest sends</b>
        {data.recent.length === 0 ? <s-text>Nothing has been sent yet.</s-text> : (
          <TidyTable maxHeight="40vh">
            <thead><tr><th>When</th><th>Supplier</th><th>Email</th><th>Sent to</th><th>Unanswered</th></tr></thead>
            <tbody>
              {data.recent.map((r) => (
                <tr key={r.id}>
                  <td>{fmt(r.sentAt)}</td><td>{r.supplier}</td><td>{KIND[r.kind] ?? r.kind}</td><td className="tt-clip" title={r.recipient}>{r.recipient}</td>
                  <td>{r.flagged ? 'Flagged: no answer' : ''}</td>
                </tr>
              ))}
            </tbody>
          </TidyTable>
        )}
      </s-stack>
    </s-section>
  );
}
