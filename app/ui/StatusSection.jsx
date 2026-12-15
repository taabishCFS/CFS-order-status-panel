import { useState } from 'react';
import LegacyButton from './LegacyButton.jsx';
import { canSave } from '../../extensions/cfs-order-status/src/canSave';
import { headerProposal } from '../../extensions/cfs-order-status/src/detailState';
import { applyChange, CANCEL_REASONS, STOCK_ACTIONS } from '../../extensions/cfs-order-status/src/state';
import { STATUSES, labelFor, statusById } from '../../extensions/cfs-order-status/src/statuses';
import { syncStatusTag } from '../../extensions/cfs-order-status/src/tags';
import { sendAfterSave } from './EmailTick.jsx';
import { OFF_REASON } from './EmailTick.jsx';
import { emailRequest, statusEmailInput } from './emails';

const CSS = `
.cfs-status-box { background: #eef6ff; border: 1px solid #d6e6f7; border-radius: 6px; padding: 14px 18px; font-size: 13px; color: #2b3a4a; }
.cfs-status-row { display: grid; grid-template-columns: minmax(150px, 1fr) minmax(0, 2fr) auto; align-items: center; gap: 14px; }
.cfs-status-row2 { grid-template-columns: minmax(150px, 1fr) 1fr 1fr; margin-top: 10px; padding-top: 10px; border-top: 1px solid #d6dfe9; }
.cfs-status-label { font-size: 13px; }
.cfs-status-select { width: 100%; height: 34px; border: 1px solid #c9ced6; border-radius: 4px; background: #fff; padding: 0 8px; font: inherit; }
.cfs-status-radio { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }
.cfs-status-radio.cfs-off { opacity: .5; cursor: not-allowed; }
.cfs-status-note { margin-top: 8px; font-size: 12px; color: #52606d; }
.cfs-status-extra { margin-top: 10px; display: grid; gap: 8px; max-width: 520px; }
@media (max-width: 700px) { .cfs-status-row, .cfs-status-row2 { grid-template-columns: 1fr; } }
`;

// Order Status Updates. Like the old Go button it changes the ticked items, and the order takes the status once every item has it.
export default function StatusSection({ orderId, detail, picked, loading, loadFailed, writer, setNotice, emails, historyLink, slot }) {
  const { saving, ready, write } = writer;
  // The save state is shared by every section of the order page, so only the button pressed here shows loading.
  const [mine, setMine] = useState(false);
  const track = (fn) => async (...args) => { setMine(true); try { await fn(...args); } finally { setMine(false); } };
  const scope = 'lines'; // GO changes the ticked items, as in the old system ("Please Select a Record(s) to Action")
  const [statusId, setStatusId] = useState('');
  const [declined, setDeclined] = useState(null);
  const [emailIt, setEmailIt] = useState(false);
  const [extras, setExtras] = useState({ cancelReason: '', stockAction: '', creditNoteAmount: '', serviceRemarks: '' });
  const setExtra = (key) => (e) => { const value = e.currentTarget.value; setExtras((x) => ({ ...x, [key]: value })); };

  const lineIds = detail.lines.map((l) => l.id);
  const proposal = headerProposal(detail.state, lineIds);
  const showProposal = proposal !== null && declined !== proposal;
  const canSaveNow = ready && canSave({ saving, loading, loadFailed, statusId, scope, pickedCount: picked.length });

  async function save(forScope, status, ids, email = false) {
    // Work out the email from the record as it is now, before the save refreshes it.
    const input = statusEmailInput({ state: detail.state, allLineIds: lineIds, scope: forScope, lineIds: ids, statusId: status.id });
    let changeId = '';
    let orderChanged = forScope === 'order';
    const ok = await write((state, meta) => {
      changeId = meta.entryId;
      const next = applyChange(state, { scope: forScope, lineIds: ids, status, extras, allLineIds: lineIds, ...meta });
      orderChanged = forScope === 'order' || (next.order !== state.order && next.order?.statusId === status.id);
      return next;
    });
    if (!ok) return;
    if (!email) setNotice({ tone: 'success', text: `Status saved: ${status.label}${forScope === 'order' ? ' (whole order)' : ` on ${ids.length} item${ids.length === 1 ? '' : 's'}`}.` });
    if (email) await sendAfterSave({ body: emailRequest({ orderId, statusId: status.id, ...input, changeId }), setNotice, emails });
    if (orderChanged) {
      const tag = await syncStatusTag(orderId, status.label);
      if (!tag.ok) setNotice({ tone: 'warning', text: `Status saved, but the order tag for the Orders list could not be updated: ${tag.message}` });
    }
  }

  async function onSave() {
    const status = statusById(Number(statusId));
    setDeclined(null);
    await save(scope, status, picked, emailIt);
    setStatusId('');
    setEmailIt(false);
    setExtras({ cancelReason: '', stockAction: '', creditNoteAmount: '', serviceRemarks: '' });
  }

  // Email the customer: the old "Email" / "Save" choice. Email is greyed with the reason when the backend will not send.
  const { info, error } = emails;
  const emailOff = !info || !info.enabled;
  const emailNote = emailOff ? `Customer email is off: ${error ? 'the email status could not be loaded' : !info ? 'checking email status' : OFF_REASON[info.reason] ?? info.reason ?? 'email is off'}.` : info.mode !== 'live' ? (info.mode === 'log' ? 'Emails are only logged, not sent (log mode).' : 'Test mode: only allowed test addresses receive email.') : null;

  return (
    <div className="cfs-status-box">
      <style>{CSS}</style>
      {showProposal && (
        <s-banner tone="info" heading={`All items are now ${labelFor(proposal)}`}>
          Set the order status to {labelFor(proposal)}?
          <s-button slot="primary-action" disabled={!ready || undefined} onClick={() => save('order', statusById(proposal), [])}>Set order status</s-button>
          <s-button slot="secondary-actions" onClick={() => setDeclined(proposal)}>Not now</s-button>
        </s-banner>
      )}
      {detail.state.refund && (
        <div className="cfs-status-note">Refund due: {detail.state.refund.type === 'full' ? 'full' : 'part'} refund{detail.state.refund.reason ? ` (${detail.state.refund.reason})` : ''}, raised by {detail.state.refund.by.name}.</div>
      )}
      <div className="cfs-status-row">
        <span className="cfs-status-label">Order Status Updates</span>
        <select className="cfs-status-select" aria-label="Order status" value={statusId} onChange={(e) => setStatusId(e.target.value)}>
          <option value="">-- Select Status --</option>
          {STATUSES.map((st) => <option key={st.id} value={String(st.id)}>{st.label}</option>)}
        </select>
        <LegacyButton tone="navy" disabled={!canSaveNow || undefined} loading={(saving && mine) || undefined} onClick={track(onSave)}>Go</LegacyButton>
      </div>
      {statusId !== '' && picked.length === 0 && <div className="cfs-status-note">Tick at least one item in the Items table first.</div>}
      {(statusId === '7' || statusId === '45' || statusId === '48') && (
        <div className="cfs-status-extra">
          {statusId === '7' && (
            <s-banner tone="warning">
              Cancelling here does not refund the customer. Refund in Shopify:{' '}
              <s-link href={`shopify://admin/orders/${orderId.split('/').pop()}`}>open this order</s-link>.
            </s-banner>
          )}
          <select className="cfs-status-select" aria-label="Cancel reason" value={extras.cancelReason} onChange={(e) => setExtras((x) => ({ ...x, cancelReason: e.target.value }))}>
            <option value="">Cancel Reason</option>
            {CANCEL_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          <select className="cfs-status-select" aria-label="Free stock, send back to supplier, display or scrap" value={extras.stockAction} onChange={(e) => setExtras((x) => ({ ...x, stockAction: e.target.value }))}>
            <option value="">Select FS / SBTS / DISP / SCRAP</option>
            {STOCK_ACTIONS.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
          </select>
        </div>
      )}
      {statusId === '21' && <div className="cfs-status-extra"><s-text-field label="Credit note amount (£)" placeholder="0.00" value={extras.creditNoteAmount} onInput={setExtra('creditNoteAmount')} /></div>}
      {statusId === '15' && <div className="cfs-status-extra"><s-text-area label="Service Issue Reason/Remarks" rows={3} value={extras.serviceRemarks} onInput={setExtra('serviceRemarks')} /></div>}
      <div className="cfs-status-row cfs-status-row2">
        <span className="cfs-status-label">{historyLink}</span>
        <label className={`cfs-status-radio${emailOff ? ' cfs-off' : ''}`}>
          <input type="radio" name="cfs-status-after" checked={emailIt && !emailOff} disabled={emailOff} onChange={() => setEmailIt(true)} /> Email
        </label>
        <label className="cfs-status-radio">
          <input type="radio" name="cfs-status-after" checked={!emailIt || emailOff} onChange={() => setEmailIt(false)} /> Save
        </label>
      </div>
      {emailNote && <div className="cfs-status-note">{emailNote}</div>}
      {slot}
    </div>
  );
}
