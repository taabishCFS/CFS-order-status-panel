import { useState } from 'react';
import LegacyButton from './LegacyButton.jsx';
import { callBackendResult } from './backend';

const EXPLAIN = {
  no_expected_date: 'Expected delivery date not found, or it is not a future date. Save a future expected date first.',
  no_items: 'No item on this order has a status that can be emailed.',
  no_recipient: 'This order has no customer email address.',
  email_off: 'Email sending is switched off for this app, so nothing was sent.',
  staff_not_verified: 'Only a verified staff member can do this.',
  no_permission: 'You do not have permission to email customers. Ask a manager.',
};

// The EMAIL button beside the expected date (old "Send Expected Date Email" window): preview first, then send.
export default function ExpectedEmailPreview({ id, condition, lines, disabled, onSent }) {
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(null); // 'preview' | 'send'
  const [error, setError] = useState(null);

  async function call(action) {
    setBusy(action);
    setError(null);
    try {
      const res = await callBackendResult(`/api/orders/${encodeURIComponent(id)}/expected-email`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, condition, lines, idempotencyKey: crypto.randomUUID() }),
      });
      if (!res.ok) { setError(EXPLAIN[res.body?.error ?? res.body?.code] ?? 'The email could not be prepared. Refresh and try again.'); return null; }
      return res.body;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return null;
    } finally {
      setBusy(null);
    }
  }

  const open = async () => setPreview(await call('preview'));
  const send = async () => {
    const res = await call('send');
    if (!res) return;
    setPreview(null);
    onSent({ tone: 'success', text: `Update email queued for ${res.to}.` });
  };

  return (
    <>
      <LegacyButton tone="navy" disabled={disabled || busy !== null || undefined} loading={(busy === 'preview') || undefined} onClick={open}>EMAIL</LegacyButton>
      {error && !preview && <s-banner tone="critical" dismissible onDismiss={() => setError(null)}>{error}</s-banner>}
      {preview && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(17,24,39,.5)', overflowY: 'auto', padding: '24px 12px' }} role="dialog" aria-modal="true" aria-label="Send expected date email">
          <div style={{ maxWidth: 720, margin: '0 auto', background: '#fff', borderRadius: 8, padding: 16 }}>
            <div style={{ fontSize: 13, marginBottom: 8 }}><div>To: <b>{preview.to ?? 'no email address'}</b></div><div>Subject: <b>{preview.subject}</b></div></div>
            {preview.sentToday && <s-banner tone="warning">An update email was already sent for this order today. You can still send again if required.</s-banner>}
            {error && <s-banner tone="critical">{error}</s-banner>}
            <iframe title="Email preview" sandbox="" srcDoc={preview.html} style={{ width: '100%', height: '60vh', border: '1px solid #dde3e8' }} />
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center', paddingTop: 12 }}>
              <LegacyButton tone="navy" disabled={busy !== null || !preview.to || undefined} loading={(busy === 'send') || undefined} onClick={send}>Send Email to Customer</LegacyButton>
              <LegacyButton tone="grey" disabled={busy !== null || undefined} onClick={() => setPreview(null)}>Cancel</LegacyButton>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
