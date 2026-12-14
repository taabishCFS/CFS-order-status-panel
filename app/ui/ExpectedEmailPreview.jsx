import { useState } from 'react';
import LegacyButton from './LegacyButton.jsx';
import EmailPreviewWindow from './EmailPreviewWindow.jsx';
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
        <EmailPreviewWindow label="Send expected date email" preview={preview} busy={busy !== null} sending={busy === 'send'} error={error} onSend={send} onClose={() => setPreview(null)}>
          {preview.sentToday && <s-banner tone="warning">An update email was already sent for this order today. You can still send again if required.</s-banner>}
        </EmailPreviewWindow>
      )}
    </>
  );
}
