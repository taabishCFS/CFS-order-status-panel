import LegacyButton from './LegacyButton.jsx';
import { useCallback, useEffect, useState } from 'react';
import { useStaff } from './useStaff';
import { callProcess, processOrder } from './supplierChase';
import OrderFormCard from './OrderFormCard.jsx';

// Process Order: emails the supplier order form and sets the lines to Order in Progress.
// Shows the ORDER FORM for each supplier first (a preview that sends nothing), as the old page did, then sends when staff press Process Order.
// Give it `lineIds` (ticked lines) or `orderIds` (whole orders). `onDone` runs after a send so the page can reload.
// With `orderPage`, once every line is processed it shows "Chase Up Supplier" and when it was last processed, like the old order page.
export default function ProcessOrderButton({ lineIds, orderIds, disabled, onDone, label = 'Process Order', orderPage = false }) {
  const staff = useStaff();
  const [busy, setBusy] = useState(null); // 'preview' | 'send'
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null); // { tone, text }

  const [processed, setProcessed] = useState(null); // { at } once every line of the order is processed
  const orderKey = orderPage ? orderIds?.join() : '';
  const check = useCallback(async () => {
    if (!orderKey) return;
    const res = await callProcess({ action: 'order', orderIds: orderKey.split(','), key: 'preview', dryRun: true });
    setProcessed(res.ok && res.data.processed?.all ? { at: res.data.processed.at } : null);
  }, [orderKey]);
  useEffect(() => { check(); }, [check]);

  async function chase() {
    setBusy('send');
    const res = await callProcess({ action: 'chaseup', lineIds: preview.chaseLineIds, key: crypto.randomUUID(), dryRun: false });
    setBusy(null);
    setPreview(null);
    setResult(res.ok
      ? { tone: res.data.emails > 0 ? 'success' : 'warning', text: res.data.emails > 0 ? 'Chase-up sent to the supplier.' : 'No chase-up sent: no supplier email is saved for these lines.' }
      : { tone: 'critical', text: res.message });
  }

  async function ask() {
    setBusy('preview');
    setResult(null);
    const res = await callProcess({ action: 'order', lineIds: orderIds ? undefined : lineIds, orderIds, key: 'preview', dryRun: true });
    setBusy(null);
    if (!res.ok) { setResult({ tone: 'critical', text: res.message }); return; }
    setPreview(res.data);
  }

  async function send() {
    setBusy('send');
    const res = await processOrder({ lineIds: orderIds ? undefined : lineIds, orderIds, actor: staff, key: crypto.randomUUID() });
    setBusy(null);
    setPreview(null);
    setResult(res.ok ? { tone: res.tone, text: res.text } : { tone: 'critical', text: res.message });
    await check();
    if (res.ok && onDone) await onDone();
  }

  const done = Boolean(preview?.processed?.all);
  const nothing = preview && !done && preview.processedLines.length === 0;
  return (
    <>
      {processed ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <span>Chase Up Supplier</span>
          <LegacyButton tone="navy" disabled={!staff || busy !== null || undefined} loading={busy === 'preview' || undefined} onClick={ask}>GO</LegacyButton>
          <span>Last processed: <span style={{ color: '#c0222f' }}>{new Date(processed.at).toLocaleString('en-GB', { timeZone: 'Europe/London', dateStyle: 'short', timeStyle: 'short' })}</span></span>
        </div>
      ) : (
        <LegacyButton tone="navy" disabled={disabled || !staff || busy !== null || undefined} loading={busy === 'preview' || undefined} onClick={ask}>{label}</LegacyButton>
      )}
      {preview && (nothing || !preview.forms?.length) && (
        <s-banner tone={nothing ? 'warning' : 'info'} heading={nothing ? 'Nothing to process' : 'Process these orders?'} dismissible onDismiss={() => setPreview(null)}>
          <s-paragraph>
            {preview.emails} order form{preview.emails === 1 ? '' : 's'} will be emailed to suppliers
            {preview.handOrdered > 0 ? `, ${preview.handOrdered} line${preview.handOrdered === 1 ? '' : 's'} are for brands ordered by hand (no email)` : ''}.
            The lines then move to Order in Progress.
          </s-paragraph>
          {preview.alreadyProcessed > 0 && <s-paragraph>{preview.alreadyProcessed} line{preview.alreadyProcessed === 1 ? ' is' : 's are'} already processed and will not be sent again.</s-paragraph>}
          {preview.noSupplier.length > 0 && <s-paragraph>No email will be sent for {preview.noSupplier.join(', ')}: add the supplier email on the Suppliers page.</s-paragraph>}
          {preview.skipped > 0 && <s-paragraph>{preview.skipped} line{preview.skipped === 1 ? '' : 's'} skipped because their status cannot be ordered.</s-paragraph>}
          {!nothing && <s-button slot="primary-action" loading={busy === 'send' || undefined} onClick={send}>Process Order</s-button>}
          <s-button slot="secondary-actions" onClick={() => setPreview(null)}>Cancel</s-button>
        </s-banner>
      )}
      {preview && !nothing && preview.forms?.length > 0 && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(17,24,39,.5)', overflowY: 'auto', padding: '24px 12px' }} role="dialog" aria-modal="true" aria-label="Order form">
          <div style={{ maxWidth: 900, margin: '0 auto', background: '#f4f5f7', borderRadius: 8, padding: 16 }}>
            {preview.testTo?.length > 0 && <s-banner tone="warning">Test mode: every order form below is sent to {preview.testTo.join(', ')} instead of the supplier.</s-banner>}
            {preview.forms.map((form, i) => <OrderFormCard key={`${form.orderName}-${form.brand}-${i}`} form={form} />)}
            {preview.handOrdered > 0 && <s-paragraph>{preview.handOrdered} line{preview.handOrdered === 1 ? '' : 's'} are for brands ordered by hand (no email). They also move to Order in Progress.</s-paragraph>}
            {preview.noSupplier.length > 0 && <s-banner tone="warning">No email will be sent for {preview.noSupplier.join(', ')}: add the supplier email on the Suppliers page.</s-banner>}
            {preview.skipped > 0 && <s-paragraph>{preview.skipped} line{preview.skipped === 1 ? '' : 's'} skipped because their status cannot be ordered.</s-paragraph>}
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center', padding: '8px 0 4px' }}>
              {done ? (
                <>
                  <LegacyButton tone="grey" disabled>Order Processed...</LegacyButton>
                  <LegacyButton tone="navy" loading={busy === 'send' || undefined} disabled={busy === 'send' || undefined} onClick={chase}>Chaseup Supplier</LegacyButton>
                </>
              ) : (
                <LegacyButton tone="navy" loading={busy === 'send' || undefined} disabled={busy === 'send' || undefined} onClick={send}>Process Order</LegacyButton>
              )}
              <LegacyButton tone="grey" disabled={busy === 'send' || undefined} onClick={() => setPreview(null)}>Cancel</LegacyButton>
            </div>
          </div>
        </div>
      )}
      {result && <s-banner tone={result.tone} dismissible onDismiss={() => setResult(null)}>{result.text}</s-banner>}
    </>
  );
}
