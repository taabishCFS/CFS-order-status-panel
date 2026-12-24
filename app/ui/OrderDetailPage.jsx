import LegacyButton from './LegacyButton.jsx';
import { useEffect, useRef, useState } from 'react';
import { getShop } from './orderLink';
import { installStoreFetch } from './storeFetch';
import { setViaServer } from '../../extensions/cfs-order-status/src/readOnly';
import { loadOlderViaServer } from './historyApi';
import { describeEntry, scopeLabel } from '../../extensions/cfs-order-status/src/historyText';
import { deliveryOf, expectedOf } from '../../extensions/cfs-order-status/src/lineInfo';
import { labelFor } from '../../extensions/cfs-order-status/src/statuses';
import { callBackend } from './backend';
import CollapsibleBox from './CollapsibleBox.jsx';
import { BTN_CSS } from './LegacyButton.jsx';
import InternalNotesSection from './InternalNotesSection.jsx';
import ItemActionsBar from './ItemActionsBar.jsx';
import InlineNotice from './InlineNotice.jsx';
import MarkBalancePaid from './MarkBalancePaid.jsx';
import ConfigurationSection from './ConfigurationSection.jsx';
import CustomerSection from './CustomerSection.jsx';
import DamageSection from './DamageSection.jsx';
import DeliveryBookingSection from './DeliveryBookingSection.jsx';
import EmailedPill from './EmailedPill.jsx';
import ExpectedHistoryLink from './ExpectedHistoryLink.jsx';
import BookingStrip from './BookingStrip.jsx';
import { deliveryDateText } from './bookingStrip';
import DocumentsSection from './DocumentsSection.jsx';
import LineStockButtons, { stockButtonsWanted } from './LineStockButtons.jsx';
import { useOrderStock } from './useOrderStock';
import AssignedStockBox from './AssignedStockBox.jsx';
import StatusHistoryLink from './StatusHistoryLink.jsx';
import EmailComposer from './EmailComposer.jsx';
import EmailsSection from './EmailsSection.jsx';
import OrderTicketsBox from './OrderTicketsBox.jsx';
import ExpectedDateSection from './ExpectedDateSection.jsx';
import BalanceReminderSection from './BalanceReminderSection.jsx';
import ReviewSection from './ReviewSection.jsx';
import NotesSection from './NotesSection.jsx';
import RefundSection from './RefundSection.jsx';
import ProcessOrderButton from './ProcessOrderButton.jsx';
import ServicesSection from './ServicesSection.jsx';
import StatusSection from './StatusSection.jsx';
import { placeRemoved, replacedBy } from './replacedRows';
import TrackingSection from './TrackingSection.jsx';
import SupplierInvoiceSection from './SupplierInvoiceSection.jsx';
import { useEmails } from './useEmails';
import { buildLog, loadActivity } from './activity';
import { useOrderDetail } from './useOrderDetail';
import { useWriter } from './useWriter';

const money = (m) => (m ? `${m.currency} ${m.amount}` : 'Unavailable');
const dmy = (iso) => (iso ? iso.split('-').reverse().join('/') : 'Not set');
const when = (iso) => new Date(iso).toLocaleString('en-GB');

const TotalRow = ({ label, value, strong }) => (
  <s-stack direction="inline" gap="base" justifyContent="space-between">
    <s-text type={strong ? 'strong' : undefined}>{label}</s-text>
    <s-text type={strong ? 'strong' : undefined}>{value}</s-text>
  </s-stack>
);

// One column of the page grid. Defined here, outside the page, so it keeps its identity and the boxes inside keep what was typed.
const Column = ({ children }) => <div className="cfs-col">{children}</div>;

// The legacy page's columns as plain CSS (Shopify's grid component did not apply a responsive column setting): three columns
// (billing | shipping | working boxes at double width) and, lower down, two. Under 900px wide everything stacks.
const LOG_CSS = `
.cfs-log { width: 100%; border-collapse: collapse; font-size: 12px; margin: 8px 0; }
.cfs-log th { text-align: left; background: #2f4560; color: #fff; padding: 6px 8px; }
.cfs-log td { padding: 6px 8px; border-bottom: 1px solid #e3e8ee; vertical-align: top; }
.cfs-log tr:nth-child(even) td { background: #f5f8fb; }
`;

const LAYOUT_CSS = `
.cfs-cols { display: grid; gap: 16px; align-items: start; }
.cfs-cols3 { grid-template-columns: 1fr 1fr 2fr; }
.cfs-cols3 > .cfs-col3 { grid-column: 3; grid-row: 1 / span 2; }
.cfs-cols3 > .cfs-status-wrap { grid-column: 1 / span 2; grid-row: 2; }
.cfs-cols2 { grid-template-columns: 1fr 1fr; }
.cfs-col { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
.cfs-orderno { font-size: 30px; font-weight: 700; line-height: 1.1; white-space: nowrap; }
.cfs-actions { display: flex; flex-direction: column; gap: 12px; }
.cfs-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; padding: 14px 16px; border-radius: 6px; }
.cfs-bar-white { background: #fff; }
.cfs-bar-grey { background: #ececec; }
${BTN_CSS}
@media (max-width: 900px) { .cfs-cols3, .cfs-cols2 { grid-template-columns: 1fr; } .cfs-cols3 > .cfs-col3, .cfs-cols3 > .cfs-status-wrap { grid-column: auto; grid-row: auto; } }
`;

export default function OrderDetailPage({ id, store = null, storeName = null }) {
  const orderId = `gid://shopify/Order/${id}`;
  // An order of another linked store (or of a sister store whose records live in the app) goes through the server: its Shopify calls are
  // read with that store's own key and the status record is kept in the app's own table. Installed while rendering so the first load uses it.
  const uninstallRef = useRef(null);
  if (store && !uninstallRef.current) uninstallRef.current = installStoreFetch(store);
  useEffect(() => {
    if (store && !uninstallRef.current) uninstallRef.current = installStoreFetch(store);
    setViaServer(Boolean(store));
    return () => { uninstallRef.current?.(); uninstallRef.current = null; setViaServer(false); };
  }, [store]);
  const foreign = Boolean(store) && store.toLowerCase() !== getShop().toLowerCase();
  const { detail, customer, loading, loadFailed, notice, setNotice, refresh } = useOrderDetail(orderId);
  const emails = useEmails(id);
  const [refreshClicked, setRefreshClicked] = useState(false); // so only Refresh spins when it is pressed, not on other reloads
  const [older, setOlder] = useState({ entries: [], cursor: null, hasNext: true, loading: false, error: null });
  const [picked, setPicked] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [deliveryLog, setDeliveryLog] = useState([]);
  const [showHistory, setShowHistory] = useState(true);
  const [events, setEvents] = useState([]);
  const [visible, setVisible] = useState(5);
  // Staff member verified by the backend from the session token; null when unavailable.
  const [verified, setVerified] = useState(null);
  useEffect(() => {
    callBackend('api/whoami').then((r) => setVerified(r?.staff?.name ? r.staff : null)).catch(() => setVerified(null));
  }, []);
  // Who had this order open before this staff member; recorded when a verified staff member opens it.
  const [lastOpen, setLastOpen] = useState(undefined); // undefined: not known, null: nobody before, else { name, at }
  useEffect(() => {
    if (!verified) return;
    callBackend(`api/orders/${id}/opened`, { method: 'POST' }).then((r) => setLastOpen(r?.ok ? r.last : undefined)).catch(() => setLastOpen(undefined));
  }, [verified?.name, id]);
  const resetOlder = () => setOlder({ entries: [], cursor: null, hasNext: true, loading: false, error: null });
  const writer = useWriter({
    orderId,
    detail,
    verified,
    refresh,
    setNotice,
    afterSave: () => {
      resetOlder();
      setPicked([]);
    },
  });
  const toggle = (lineId, on) => setPicked((p) => (on ? [...p, lineId] : p.filter((x) => x !== lineId)));

  // Emails, notes and the review request come from the app's own tables; reload them when the emails list changes.
  // (A hook: it must stay above the early returns below.)
  const emailCount = emails.info?.emails.length ?? 0;
  useEffect(() => { loadActivity(id).then((e) => e && setEvents(e)); }, [id, emailCount]);
  const stock = useOrderStock(id); // a hook: stays above the early return
  if (!detail) {
    return (
      <s-page inlineSize="large" heading="Order">
        <s-link href="/">← Orders</s-link>
        <s-button slot="secondary-actions" href="/dashboard">Dashboard</s-button>
        {notice && <s-banner tone={notice.tone} heading="Could not load this order">{notice.text}</s-banner>}
        {loading && <s-spinner accessibilityLabel="Loading order" />}
      </s-page>
    );
  }

  const { state, lines } = detail;
  const total = state.totalEntries ?? state.history.length;
  const shownIds = new Set([...state.history, ...older.entries].map((h) => h.id));
  const canShowOlder = total > state.history.length && older.hasNext;
  const titleOf = (target) => {
    const l = lines.find((x) => x.id === target);
    return l ? `${l.title}${l.variantTitle ? ` (${l.variantTitle})` : ''}` : 'Removed line';
  };
  const log = buildLog([...state.history, ...older.entries], events, titleOf);

  async function showOlder() {
    setOlder((o) => ({ ...o, loading: true, error: null }));
    try {
      const page = await loadOlderViaServer(orderId, { after: older.cursor });
      setOlder((o) => ({
        entries: [...o.entries, ...page.entries.filter((e) => !shownIds.has(e.id))],
        cursor: page.endCursor,
        hasNext: page.hasNextPage,
        loading: false,
        error: null,
      }));
    } catch (e) {
      setOlder((o) => ({ ...o, loading: false, error: e.message }));
    }
  }

  const reload = () => {
    resetOlder();
    return refresh();
  };

  const customerProps = { id, orderId, detail, customer, writer, verified, reload, setNotice, statusLabel: state.order ? labelFor(state.order.statusId) : 'Not set' };
  const currency = detail.totals.total?.currency ?? 'GBP';

  // The legacy order page: the order number with the print buttons, then billing, shipping and the working boxes in three columns,
  // the status and items full width, and notes, email, damage, totals and history underneath.
  // Items swapped for another stay on the table greyed out, above the product that replaced them (as in the old order page).
  // A configuration price line belongs to its product; it is not ticked or refunded on its own.
  const tickable = lines.filter((l) => !/\[cfg:\d+:v\d+\]/.test(l.title));
  const historyAll = [...state.history, ...older.entries];
  const placed = placeRemoved(lines, detail.removed ?? [], historyAll);
  const greyedRow = (r) => {
    const by = replacedBy(historyAll, r);
    const grey = { color: '#8a8f98' };
    return (
      <s-table-row key={`removed-${r.id}`}>
        <s-table-cell />
        <s-table-cell><span style={grey}>=====</span><span style={grey}>{r.title}{r.variantTitle ? ` (${r.variantTitle})` : ''}</span></s-table-cell>
        <s-table-cell><span style={grey}>{r.sku || 'Unavailable'}</span></s-table-cell>
        <s-table-cell><span style={grey}>{r.quantity}</span></s-table-cell>
        <s-table-cell><span style={grey}>{money(r.unit)}</span></s-table-cell>
        <s-table-cell><span style={grey}>{dmy(expectedOf(state, r.id))}</span></s-table-cell>
        <s-table-cell><span style={grey}>--</span></s-table-cell>
        <s-table-cell><span style={grey}>{state.supplierDelivered?.[r.id] ? dmy(state.supplierDelivered[r.id].date) : '—'}</span></s-table-cell>
        <s-table-cell><span style={grey}>{state.lines[r.id] ? labelFor(state.lines[r.id].statusId) : 'Not set'}</span></s-table-cell>
        <s-table-cell><span style={grey}>{money(r.discount)}</span></s-table-cell>
        <s-table-cell><span style={grey}>{money(r.final)}{by ? `  ${by.name}` : ''}</span></s-table-cell>
      </s-table-row>
    );
  };

  // Each box shows its own messages under its buttons: `at('name')` gives that box a setNotice, a writer and the slot to show them in.
  const at = (name) => ({
    setNotice: (n) => setNotice(n ? { ...n, scope: name } : null),
    writer: { ...writer, write: (build, actor) => writer.write(build, actor, name) },
    slot: <InlineNotice notice={notice} scope={name} onDismiss={() => setNotice(null)} onRefresh={reload} />,
  });
  const customerAt = (part) => at(`customer-${part}`);

  return (
    <s-page inlineSize="large">
      <style>{LAYOUT_CSS}</style>
      <s-button slot="secondary-actions" href="/">Orders</s-button>
      <s-button slot="secondary-actions" href="/dashboard">Dashboard</s-button>
      {!foreign && <s-button slot="secondary-actions" href={`shopify://admin/orders/${id}`}>Open in Shopify</s-button>}
      <s-button slot="primary-action" onClick={async () => { setRefreshClicked(true); try { await reload(); } finally { setRefreshClicked(false); } }} loading={(loading && refreshClicked) || undefined}>Refresh</s-button>

      {foreign && <s-banner tone="info">This order belongs to {storeName || store}. It is worked here: its status, dates, notes and emails are kept in this app. Changes that must reach Shopify go to that store.</s-banner>}
      {notice && !notice.scope && (
        <s-banner tone={notice.tone}>
          {notice.text}
          {notice.refresh && <s-button slot="secondary-actions" onClick={reload}>Refresh</s-button>}
        </s-banner>
      )}

      <s-section>
        <s-stack direction="block" gap="small">
          <s-stack direction="inline" gap="large" alignItems="start">
            <span className="cfs-orderno">{detail.name}</span>
            <DocumentsSection compact id={id} detail={detail} lines={lines} picked={picked} verified={verified} email={customer && !customer.restricted ? customer.email : undefined} />
          </s-stack>
          {verified && <s-text color="subdued">Verified as {verified.name}</s-text>}
          {writer.staff
            ? <s-text color="subdued">{writer.staff.name}</s-text>
            : writer.staff === null && !verified && (
              <s-text-field label="Your name (shown as unverified in the history)" value={writer.name} onInput={(e) => writer.setName(e.currentTarget.value)} />
            )}
        </s-stack>
      </s-section>

      <div className="cfs-cols cfs-cols3">
        <Column>
          <CustomerSection {...customerProps} part="billing" />
          <CustomerSection {...customerProps} part="info" />
          <CustomerSection {...customerProps} part="instructions" />
          <NotesSection key={detail.state.instructions?.at ?? 'none'} detail={detail} {...at("instructions")} part="instructions" />
        </Column>
        <Column>
          <CustomerSection {...customerProps} {...customerAt("shipping")} part="shipping" />
          <ReviewSection id={id} verified={verified} emails={emails} {...at("review")} />
          <BalanceReminderSection id={id} balance={detail.breakdown.balance} verified={verified} emails={emails} {...at("balance")} />
          <AssignedStockBox id={id} verified={verified} />
        </Column>
        <div className="cfs-col cfs-col3">
          <s-section heading="Process Order & Chase Up">
            <ProcessOrderButton orderIds={[`gid://shopify/Order/${id}`]} onDone={reload} label="Process Order (all lines)" orderPage />
          </s-section>
          <SupplierInvoiceSection id={id} lines={lines} currency={currency} verified={verified} />
          <CollapsibleBox heading="Expected date & customer update">
            <ExpectedDateSection id={id} orderId={orderId} detail={detail} verified={verified} picked={picked} {...at("expected")} emails={emails}
              history={<ExpectedHistoryLink history={[...state.history, ...older.entries]} bookings={deliveryLog} lines={lines} canShowOlder={canShowOlder} loadingOlder={older.loading} onShowOlder={showOlder} />} />
          </CollapsibleBox>
          <CollapsibleBox heading="Book Delivery">
            <DeliveryBookingSection id={id} lines={lines} picked={picked} {...at("delivery")} onLoaded={setBookings} onHistory={setDeliveryLog} />
          </CollapsibleBox>
          <CollapsibleBox heading="Payment & Refund">
            <RefundSection id={id} detail={detail} picked={picked} verified={verified} {...at("refund")} />
          </CollapsibleBox>
          <CollapsibleBox heading="Tracking">
            <TrackingSection orderId={orderId} detail={detail} emails={emails} {...at("tracking")} />
          </CollapsibleBox>
        </div>
        <div className="cfs-status-wrap">
          <StatusSection orderId={orderId} detail={detail} picked={picked} loading={loading} loadFailed={loadFailed} {...at("status")} emails={emails}
            historyLink={<StatusHistoryLink history={[...state.history, ...older.entries]} lines={lines} canShowOlder={canShowOlder} loadingOlder={older.loading} onShowOlder={showOlder} />} />
        </div>
      </div>

      <s-section heading="Items" padding="none">
        <s-table>
          <s-table-header-row>
            <s-table-header>
              <s-checkbox label="Select all items" labelAccessibilityVisibility="exclusive" checked={tickable.length > 0 && tickable.every((l) => picked.includes(l.id))} onChange={(e) => setPicked(e.currentTarget.checked ? tickable.map((l) => l.id) : [])} />
            </s-table-header>
            <s-table-header listSlot="primary">Product</s-table-header>
            <s-table-header>SKU</s-table-header>
            <s-table-header format="numeric">Qty</s-table-header>
            <s-table-header format="numeric">Unit price</s-table-header>
            <s-table-header>Expected date</s-table-header>
            <s-table-header>Delivery date</s-table-header>
            <s-table-header>Supplier delivered</s-table-header>
            <s-table-header>Line status</s-table-header>
            <s-table-header format="numeric">Discount</s-table-header>
            <s-table-header format="numeric">Final price</s-table-header>
          </s-table-header-row>
          <s-table-body>
            {[...placed.top.map((r) => greyedRow(r)), ...lines.flatMap((l) => [
              ...(placed.before.get(l.id) ?? []).map((r) => greyedRow(r)),
              <s-table-row key={l.id}>
                <s-table-cell>
                  {/* A configuration price line belongs to its product; it is not ticked or refunded on its own. */}
                  {!/\[cfg:\d+:v\d+\]/.test(l.title) && (
                    <s-checkbox label={`Select ${l.title}`} labelAccessibilityVisibility="exclusive" checked={picked.includes(l.id)} onChange={(e) => toggle(l.id, e.currentTarget.checked)} />
                  )}
                </s-table-cell>
                <s-table-cell>{l.title}{l.variantTitle ? ` (${l.variantTitle})` : ''}<LineStockButtons id={id} orderName={detail.name} line={l} statusId={state.lines[l.id]?.statusId} stock={stock} verified={verified} />
                  {/* The booking badge and the Email? pill share one line. */}
                  <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginTop: 4 }}>
                    {(bookings.some((b) => b.lineId === l.id) || deliveryOf(state, l.id) === 'confirmed') && (
                      <BookingStrip booking={bookings.find((b) => b.lineId === l.id)} stamp={state.delivery?.[l.id]} />
                    )}
                    {!/\[cfg:\d+:v\d+\]/.test(l.title) && <EmailedPill emailed={bookings.some((b) => b.lineId === l.id && b.emailed)} />}
                  </div>
                </s-table-cell>
                <s-table-cell>{l.sku || 'Unavailable'}</s-table-cell>
                <s-table-cell>{l.quantity}</s-table-cell>
                <s-table-cell>{money(l.unit)}</s-table-cell>
                <s-table-cell>{dmy(expectedOf(state, l.id))}</s-table-cell>
                <s-table-cell>{deliveryDateText(bookings.find((b) => b.lineId === l.id), deliveryOf(state, l.id))}</s-table-cell>
                <s-table-cell>{state.supplierDelivered?.[l.id] ? dmy(state.supplierDelivered[l.id].date) : '—'}</s-table-cell>
                <s-table-cell>{state.lines[l.id] ? labelFor(state.lines[l.id].statusId) : 'Not set'}</s-table-cell>
                <s-table-cell>{money(l.discount)}</s-table-cell>
                <s-table-cell>{money(l.final)}</s-table-cell>
              </s-table-row>,
              // The stock buttons get a row of their own at the right of the table, as in the old page.
              ...(stockButtonsWanted({ line: l, statusId: state.lines[l.id]?.statusId, stock }).free || stockButtonsWanted({ line: l, statusId: state.lines[l.id]?.statusId, stock }).container ? [
                <s-table-row key={`${l.id}-stock`}>
                  {Array.from({ length: 10 }, (_, i) => <s-table-cell key={i} />)}
                  <s-table-cell><div style={{ display: 'flex', justifyContent: 'flex-end', overflow: 'visible' }}><LineStockButtons part="buttons" id={id} orderName={detail.name} line={l} statusId={state.lines[l.id]?.statusId} stock={stock} verified={verified} /></div></s-table-cell>
                </s-table-row>,
              ] : []),
            ])]}
          </s-table-body>
        </s-table>
      </s-section>

      <ItemActionsBar orderId={orderId} id={id} lines={lines} picked={picked} verified={verified} reload={reload} emails={emails} {...at("items")} />
      <ConfigurationSection id={id} currency={currency} verified={verified} reload={reload} {...at("configuration")} />

      <div className="cfs-cols cfs-cols2">
        <Column>
          <InternalNotesSection id={id} verified={verified} />
          <EmailComposer id={id} verified={verified} canSend emails={emails} {...at("composer")} />
          <EmailsSection emails={emails} canRetry={Boolean(verified)} />
          <DamageSection id={id} lines={lines} verified={verified} />
        </Column>
        <Column>
      <s-section heading="Totals">
        <s-stack direction="block" gap="small-300">
          <TotalRow label="Subtotal" value={money(detail.totals.subtotal)} />
          {detail.breakdown.offer && <TotalRow label="Offer discount" value={`(-) ${money(detail.breakdown.offer)}`} />}
          {detail.breakdown.coupons.map((c) => (
            <TotalRow key={c.code} label={`Coupon [${c.code}]${c.percent !== null ? ` [${c.percent.toFixed(2)}%]` : ''}`} value={`(-) ${money(c.amount)}`} />
          ))}
          {detail.breakdown.adjustments && <TotalRow label="Price adjustments" value={`(-) ${money(detail.breakdown.adjustments)}`} />}
          {detail.breakdown.delivery.length === 0 && <TotalRow label="Delivery" value={money(detail.totals.shipping)} />}
          {detail.breakdown.delivery.map((d, i) => (
            <TotalRow key={i} label={d.title} value={Number(d.price.amount) === 0 ? 'Free' : money(d.price)} />
          ))}
          <TotalRow strong label="Grand total" value={money(detail.totals.total)} />
          <TotalRow label="Paid" value={money(detail.breakdown.paid)} />
          <TotalRow label="Balance" value={money(detail.breakdown.balance)} />
          {detail.breakdown.refunded && Number(detail.breakdown.refunded.amount) > 0 && <TotalRow label="Refunded" value={money(detail.breakdown.refunded)} />}
          <MarkBalancePaid id={id} balance={detail.breakdown.balance} reload={reload} {...at("totals")} />
        </s-stack>
      </s-section>
          <ServicesSection id={id} verified={verified} reload={reload} {...at("services")} />
      <s-section heading={`Activity log (${log.length}${canShowOlder ? '+' : ''})`}>
        <style>{LOG_CSS}</style>
        {lastOpen !== undefined && <s-text color="subdued">{lastOpen ? `Last opened by ${lastOpen.name} on ${when(lastOpen.at)}` : 'Not opened by anyone before you.'}</s-text>}
        <s-stack direction="inline" gap="small">
          <LegacyButton tone="navy" onClick={() => setShowHistory((v) => !v)}>{showHistory ? 'Hide log' : 'Show log'}</LegacyButton>
          <LegacyButton tone="navy" onClick={() => loadActivity(id).then((e) => e && setEvents(e))}>Refresh log</LegacyButton>
        </s-stack>
        {showHistory && <>
        {log.length === 0 && <s-text>No activity yet.</s-text>}
        {log.length > 0 && (
          <table className="cfs-log">
            <thead><tr><th>Date</th><th>By</th><th>Type</th><th>Update</th></tr></thead>
            <tbody>
              {log.slice(0, visible).map((r) => (
                <tr key={r.id}>
                  <td>{when(r.at)}</td>
                  <td>{r.by}</td>
                  <td>{r.type}</td>
                  <td>{r.lines.map((t, i) => <div key={i}>{t}</div>)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {older.error && <s-banner tone="warning">Older history could not be loaded: {older.error}</s-banner>}
        <s-stack direction="inline" gap="small">
          {visible < log.length && <LegacyButton tone="navy" onClick={() => setVisible((v) => v + 10)}>Show 10 more</LegacyButton>}
          {visible >= log.length && canShowOlder && <LegacyButton tone="navy" loading={older.loading || undefined} onClick={showOlder}>Show older history</LegacyButton>}
        </s-stack>
        </>}
      </s-section>
        <OrderTicketsBox id={id} orderName={detail.name} email={customer && !customer.restricted ? customer.email : undefined} customerName={customer && !customer.restricted ? (customer.billing?.[0] || customer.shipping?.[0] || '') : ''} />
        </Column>
      </div>
    </s-page>
  );
}
