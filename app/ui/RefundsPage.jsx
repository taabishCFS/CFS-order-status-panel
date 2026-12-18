import LegacyButton from './LegacyButton.jsx';
import { useCallback, useEffect, useState } from 'react';
import { useStaff } from './useStaff';
import Pager from './Pager.jsx';
import { formatDate, formatMoney, gatewayLabel, rangeText } from './orderList';
import { claimOptions, exportChoice, loadRefundExportLink, loadRefundList, recordRefunded, refundAction, refundedText, sortLink, titleFor, uploadRefundAttachment } from './refundList';
import { REASON_OPTIONS, reasonLabel } from './refunds';
import { installStoreFetch } from './storeFetch';
import { getShop } from './orderLink';

const EMPTY_ADD = { reason: '', type: '', orderName: '', amount: '', transactionId: '', notes: '' };
const numericId = (gid) => gid.split('/').pop();
const ucfirst = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : '');
const COLUMNS = [
  ['added', 'Added On'], ['order', 'Order No'], [null, 'Type'], [null, 'Pay By'], ['reason', 'Reason'], ['notes', 'Notes'],
  [null, 'Paid Amount'], ['amount', 'Refund Amount'], ['refunded', 'Refund Status / Transaction'], [null, 'Claim'], [null, 'Attachment'], [null, 'Email'],
];

// The old list's table: boxed cells, small capital headings, pale amount boxes.
const CSS = `
.cfs-rf-wrap { overflow-x: auto; background: #fff; border: 1px solid #dbe1ea; border-radius: 6px; }
.cfs-rf { width: 100%; border-collapse: collapse; font-size: 13px; color: #1f2a37; }
.cfs-rf th { background: #eef2f7; border: 1px solid #dbe1ea; padding: 10px 8px; font-size: 11px; font-weight: 700; text-transform: uppercase; text-align: left; white-space: nowrap; }
.cfs-rf th button { font: inherit; text-transform: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; }
.cfs-rf td { border-top: 1px solid #dbe1ea; padding: 12px 8px; vertical-align: middle; }
.cfs-rf-stack { display: flex; flex-direction: column; align-items: center; gap: 8px; }
.cfs-rf-stack .cfs-rf-small { margin: 0; text-align: center; }
.cfs-rf tbody tr:nth-child(odd) { background: #f1f4f9; }
.cfs-rf-mid { text-align: center; }
.cfs-rf-box { border: 1px solid #d3dcea; background: #e6edf7; border-radius: 4px; padding: 7px 10px; }
.cfs-rf-amount { display: inline-block; border: 1px solid #f3c9c5; background: #fdeeec; color: #b02a2a; border-radius: 4px; padding: 6px 12px; font-weight: 700; font-size: 14px; }
.cfs-rf-small { color: #6b7685; font-size: 11px; margin-top: 4px; }
.cfs-rf-missing { color: #b02a2a; }
.cfs-rf-txn { display: flex; gap: 6px; align-items: stretch; justify-content: center; }
.cfs-rf-txn input { font: inherit; font-size: 12px; min-width: 0; width: 150px; padding: 7px 8px; border: 1px solid #c9d2de; border-radius: 4px; }
.cfs-rf input[type=file].cfs-file { width: 215px; }
.cfs-rf select { font: inherit; font-size: 12px; padding: 5px; }
.cfs-rf a { color: #1f5fa8; }
`;

// Accounts refund list (legacy Refundable Orders). Pending requests wait here until accounts refund in the payment
// provider and save its transaction ID. No money moves in this app.
export default function RefundsPage() {
  const [applied, setApplied] = useState({ page: 1, all: false, from: '', to: '', q: '', view: null, sort: null, dir: 'desc' });
  const [draft, setDraft] = useState({ from: '', to: '', q: '' });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshClicked, setRefreshClicked] = useState(false); // so only Refresh spins when it is pressed, not on other reloads
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null); // { tone, text, link? }
  const [picked, setPicked] = useState(() => new Set());
  const [confirming, setConfirming] = useState(false);
  const [adding, setAdding] = useState(false);
  const [add, setAdd] = useState(EMPTY_ADD);
  const [txn, setTxn] = useState({});
  const [busy, setBusy] = useState(null);
  const staff = useStaff(); // undefined while checking, null when nobody can be verified

  const load = useCallback(async () => {
    setLoading(true);
    const res = await loadRefundList(applied);
    if (res.ok) { setData(res.data); setError(null); } else setError(res.message);
    setPicked(new Set());
    setConfirming(false);
    setLoading(false);
  }, [applied]);

  useEffect(() => { load(); }, [load]);

  const rows = data?.rows ?? [];
  const view = data?.view ?? 'pending';
  const allPicked = rows.length > 0 && rows.every((r) => picked.has(r.id));
  const verified = !!staff;
  const toggle = (id) => setPicked((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const toggleAll = () => setPicked(allPicked ? new Set() : new Set(rows.map((r) => r.id)));
  const goPage = (page) => setApplied((a) => ({ ...a, page, all: false }));

  // Legacy: PENDING and REFUNDED start a fresh list; GO keeps the chosen view; searching an order number drops the other filters.
  const showView = (v) => { setDraft({ from: '', to: '', q: '' }); setApplied({ page: 1, all: false, from: '', to: '', q: '', view: v, sort: null, dir: 'desc' }); };
  const goDates = () => setApplied((a) => ({ ...a, page: 1, all: false, from: draft.from, to: draft.to }));
  const search = (q) => setApplied({ page: 1, all: false, from: '', to: '', q: q.trim(), view: null, sort: null, dir: 'desc' });
  const sortBy = (key) => setApplied((a) => ({ ...a, page: 1, all: false, ...sortLink(a, key) }));

  // Runs one change, then reloads. A refund with a transaction ID also goes in the order's history.
  async function run(id, body, done, history) {
    const row = String(id).replace(/^mail-/, ''); // the message shows in the row that was pressed
    setBusy(id);
    setNotice(null);
    const res = await refundAction(body);
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message, row }); setBusy(null); return false; }
    let text = done(res.body);
    let tone = 'success';
    if (history) {
      // An order of another store keeps its history in this app; route the write through that store, like the order page does.
      const req = history(res.body);
      const other = req.orderShop && String(req.orderShop).toLowerCase() !== String(getShop()).toLowerCase() ? req.orderShop : null;
      const undo = other ? installStoreFetch(other) : null;
      let rec;
      try { rec = await recordRefunded(req, staff); } finally { undo?.(); }
      if (!rec.ok) { tone = 'warning'; text += ` The history entry on the order was not recorded: ${rec.message}`; }
    }
    setNotice({ tone, text, row });
    await load();
    setBusy(null);
    return true;
  }

  const saveTransaction = (r) =>
    !(txn[r.id] ?? '').trim()
      ? setNotice({ tone: 'warning', text: 'Enter the transaction ID from the payment provider first.', row: r.id })
      : run(r.id, { action: 'markRefunded', id: r.id, transactionId: txn[r.id] ?? '' }, () => `${r.orderName} marked as refunded.`, (b) => b.request);

  async function attach(r, file) {
    if (!file) return;
    setBusy(`file-${r.id}`);
    setNotice(null);
    const res = await uploadRefundAttachment(r.id, file);
    setNotice(res.ok ? { tone: 'success', text: `${file.name} attached to ${r.orderName}.`, row: r.id } : { tone: 'critical', text: res.message, row: r.id });
    if (res.ok) await load();
    setBusy(null);
  }

  // The old "Contact" button: the Refund Initiated email, with the attachment if there is one.
  const contact = (r) => run(`mail-${r.id}`, { action: 'email', id: r.id }, () => `Refund email queued for ${r.orderName}.`);

  const changeClaimable = (r, value) => run(r.id, { action: 'claimable', id: r.id, value }, () => 'Claimable choice saved.');

  async function confirmRemove() {
    setConfirming(false);
    await run('remove', { action: 'remove', ids: [...picked] }, (b) => `${b.count} record${b.count === 1 ? '' : 's'} removed from the list.`);
  }

  async function submitAdd() {
    const ok = await run('add', { action: 'add', clientKey: crypto.randomUUID(), orderName: add.orderName, reason: add.reason, type: add.type, amount: add.amount, notes: add.notes, transactionId: add.transactionId },
      () => 'Order added to the refund list.',
      add.transactionId.trim() ? (b) => b.request : undefined);
    if (ok) { setAdd(EMPTY_ADD); setAdding(false); }
  }

  async function exportCsv() {
    const choice = exportChoice({ from: draft.from, to: draft.to, view: applied.view }, [...picked]);
    if ('message' in choice) { setNotice({ tone: 'warning', text: choice.message }); return; }
    setBusy('export');
    const res = await loadRefundExportLink(choice.kind === 'filtered' ? { kind: 'filtered', filters: { ...applied, from: draft.from, to: draft.to } } : choice);
    setBusy(null);
    setNotice(res.ok ? { tone: 'success', text: 'Your export is ready (the link works for 5 minutes).', link: res.data } : { tone: 'critical', text: res.message });
  }

  async function exportByDate() {
    if (!draft.from || !draft.to) { setNotice({ tone: 'warning', text: 'Select Start & End Date.' }); return; }
    setBusy('export-csv');
    const res = await loadRefundExportLink({ kind: 'xero', from: draft.from, to: draft.to });
    setBusy(null);
    setNotice(res.ok ? { tone: 'success', text: 'The refund list for Xero is ready (refunds dated in that range; the link works for 5 minutes).', link: res.data } : { tone: 'critical', text: res.message });
  }

  return (
    <s-page inlineSize="large" heading="Refundable Orders">
      <s-button slot="secondary-actions" href="/dashboard">Dashboard</s-button>
      <s-button slot="secondary-actions" href="/">Orders</s-button>
      <s-button slot="secondary-actions" href="/orders-by-brand">Orders by Brand</s-button>
      <s-button slot="secondary-actions" href="/reports">Reports</s-button>
      <s-button slot="primary-action" onClick={async () => { setRefreshClicked(true); try { await load(); } finally { setRefreshClicked(false); } }} loading={(loading && refreshClicked) || undefined}>Refresh</s-button>

      {error && <s-banner tone="critical" heading="Could not load the refund list">{error}</s-banner>}
      {staff === null && <s-banner tone="warning">Changing the refund list needs a verified Shopify staff sign-in.</s-banner>}
      {data?.capped && <s-banner tone="warning">Showing the newest 2,000 of {data.total} records. Narrow the filters to see the rest.</s-banner>}
      {notice && !notice.row && (
        <s-banner tone={notice.tone} dismissible onDismiss={() => setNotice(null)}>
          {notice.text}
          {notice.link && <s-link href={notice.link.url} target="_blank">Download {notice.link.filename}</s-link>}
        </s-banner>
      )}

      <s-section>
        <s-stack direction="inline" gap="base" alignItems="end">
          <s-date-field label="Date from" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.currentTarget.value })} />
          <s-date-field label="Date to" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.currentTarget.value })} />
          <LegacyButton tone="navy" onClick={goDates}>GO</LegacyButton>
          <LegacyButton tone="navy" onClick={exportByDate} loading={busy === 'export-csv' || undefined}>Export Refund By Date</LegacyButton>
          <LegacyButton tone={applied.view === 'pending' ? 'red' : 'grey'} onClick={() => showView('pending')}>PENDING</LegacyButton>
          <LegacyButton tone={applied.view === 'refunded' ? 'navy' : 'grey'} onClick={() => showView('refunded')}>REFUNDED</LegacyButton>
        </s-stack>
      </s-section>

      <s-section>
        <s-stack direction="inline" gap="base" alignItems="center" justifyContent="space-between">
          <s-text>{data ? (data.total > 0 ? rangeText(data.page, 50, data.total, applied.all) : titleFor(view)) : 'Loading...'}</s-text>
          {data && <Pager page={data.page} pageCount={data.pageCount} all={applied.all} onPage={goPage} onAll={view === 'refunded' ? undefined : () => setApplied((a) => ({ ...a, all: true, page: 1 }))} />}
          <s-search-field label="Search" placeholder="Search order no" value={draft.q} onInput={(e) => setDraft({ ...draft, q: e.currentTarget.value })} onChange={(e) => search(e.currentTarget.value)} />
        </s-stack>
        <s-stack direction="inline" gap="base" alignItems="center">
          <LegacyButton tone="navy" onClick={exportCsv} loading={busy === 'export' || undefined}>Export CSV ({picked.size} ticked)</LegacyButton>
          <LegacyButton tone="red" disabled={picked.size === 0 || !verified || undefined} onClick={() => setConfirming(true)}>Remove selected ({picked.size})</LegacyButton>
          <LegacyButton tone="navy" disabled={!verified || undefined} onClick={() => setAdding(!adding)}>Add Order</LegacyButton>
        </s-stack>
        {confirming && (
          <s-banner tone="warning" heading={`Remove ${picked.size} record${picked.size === 1 ? '' : 's'}?`}>
            They leave this list. The record is kept, marked as removed with your name.
            <s-button slot="primary-action" onClick={confirmRemove}>Remove</s-button>
            <s-button slot="secondary-actions" onClick={() => setConfirming(false)}>Cancel</s-button>
          </s-banner>
        )}
      </s-section>

      {adding && (
        <s-section heading="Add Refund Order">
          <s-stack direction="block" gap="base">
            <s-select label="Reason" value={add.reason} onChange={(e) => setAdd({ ...add, reason: e.currentTarget.value })}>
              <s-option value="">Select Reason</s-option>
              {REASON_OPTIONS.map((r) => <s-option key={r.code} value={r.code}>{r.label}</s-option>)}
            </s-select>
            <s-select label="Refund type" value={add.type} onChange={(e) => setAdd({ ...add, type: e.currentTarget.value })}>
              <s-option value="">Select Refund Type</s-option>
              <s-option value="part">Part Refund</s-option>
              <s-option value="full">Full Refund</s-option>
            </s-select>
            <s-text-field label="Order No" value={add.orderName} onInput={(e) => setAdd({ ...add, orderName: e.currentTarget.value })} />
            <s-text-field label="Refundable Amount (£)" value={add.amount} onInput={(e) => setAdd({ ...add, amount: e.currentTarget.value })} />
            <s-text-field label="Transaction ID (optional)" value={add.transactionId} onInput={(e) => setAdd({ ...add, transactionId: e.currentTarget.value })} />
            <s-text-area label="Reason Notes" rows={3} value={add.notes} onInput={(e) => setAdd({ ...add, notes: e.currentTarget.value })} />
            <s-stack direction="inline" gap="base">
              <LegacyButton tone="navy" loading={busy === 'add' || undefined} onClick={submitAdd}>ADD ORDER</LegacyButton>
              <LegacyButton tone="navy" onClick={() => setAdding(false)}>Cancel</LegacyButton>
            </s-stack>
          </s-stack>
        </s-section>
      )}

      <style>{CSS}</style>
      <div className="cfs-rf-wrap">
        <table className="cfs-rf">
          <thead>
            <tr>
              <th><input type="checkbox" aria-label="Select all" checked={allPicked} onChange={toggleAll} /></th>
              {COLUMNS.map(([key, label]) => (
                <th key={label}>{key ? <button type="button" onClick={() => sortBy(key)}>{label}{applied.sort === key ? (applied.dir === 'asc' ? ' ▲' : ' ▼') : ''}</button> : label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const refunded = refundedText(r);
              const money = (minor) => formatMoney(minor, r.currency);
              return (
                <tr key={r.id}>
                  <td><input type="checkbox" aria-label={`Select ${r.orderName}`} checked={picked.has(r.id)} onChange={() => toggle(r.id)} /></td>
                  <td>{formatDate(r.createdAt)}</td>
                  <td>
                    <s-link href={`/orders/${numericId(r.orderId)}`}>{r.orderName}</s-link>
                    {r.orderDate && <div className="cfs-rf-small">({formatDate(r.orderDate)})</div>}
                  </td>
                  <td>{ucfirst(r.type)}</td>
                  <td><strong>{r.gateway ? gatewayLabel(r.gateway) : ''}</strong></td>
                  <td>{reasonLabel(r.reason)}</td>
                  <td>{ucfirst(r.notes)}</td>
                  <td>
                    <div className="cfs-rf-box">
                      Paid : {r.paidMinor === null ? '---' : money(r.paidMinor)}
                      {r.addedBy && <div>({ucfirst(r.addedBy)})</div>}
                    </div>
                  </td>
                  <td>
                    <div className="cfs-rf-stack">
                      <span className="cfs-rf-amount">{money(r.amountMinor)}</span>
                      <div className={`cfs-rf-small${refunded.missingId ? ' cfs-rf-missing' : ''}`}>Refunded : {refunded.refunded}<br />Trans. ID : {refunded.transaction}</div>
                    </div>
                  </td>
                  <td className="cfs-rf-mid"><div className="cfs-rf-stack">
                    {r.status === 'done' ? <s-badge tone="success">Refunded</s-badge> : <LegacyButton tone="red" href={`shopify:admin/orders/${numericId(r.orderId)}`} target="_blank">Refund</LegacyButton>}
                    {verified && !r.transactionId && (
                      <div className="cfs-rf-txn">
                        <input type="text" aria-label="Transaction ID" placeholder="Enter transaction ID" value={txn[r.id] ?? ''} onChange={(e) => setTxn({ ...txn, [r.id]: e.target.value })} />
                        <LegacyButton tone="navy" loading={busy === r.id || undefined} onClick={() => saveTransaction(r)}>Save</LegacyButton>
                      </div>
                    )}
                    {r.refundedAt && <div className="cfs-rf-small">{formatDate(r.refundedAt)}</div>}
                    {notice?.row === r.id && <s-banner tone={notice.tone} dismissible onDismiss={() => setNotice(null)}>{notice.text}</s-banner>}
                  </div></td>
                  <td>
                    {r.status === 'done' && r.claimableApplies && (
                      <select aria-label="Claimable" value={r.claimable ?? ''} disabled={!verified || busy === r.id} onChange={(e) => changeClaimable(r, e.target.value)}>
                        {claimOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                    )}
                  </td>
                  <td className="cfs-rf-mid"><div className="cfs-rf-stack">
                    {r.attachment && (
                      <div>{r.attachment.url ? <a href={r.attachment.url} target="_blank" rel="noreferrer">View Attachment<br />({r.attachment.name})</a> : <span>{r.attachment.name} (processing)</span>}</div>
                    )}
                    {verified && <input type="file" className="cfs-file" aria-label={`Attachment for ${r.orderName}`} disabled={busy === `file-${r.id}`} onChange={(e) => { attach(r, e.target.files?.[0]); e.target.value = ''; }} />}
                    {busy === `file-${r.id}` && <div className="cfs-rf-small">Uploading...</div>}
                  </div></td>
                  <td className="cfs-rf-mid"><div className="cfs-rf-stack">
                    <div>{r.emailed ? 'Yes' : 'No'}</div>
                    <LegacyButton tone="navy" disabled={!verified || undefined} loading={busy === `mail-${r.id}` || undefined} onClick={() => contact(r)}>Contact →</LegacyButton>
                  </div></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {loading && !data && <s-spinner accessibilityLabel="Loading refunds" />}
    </s-page>
  );
}
