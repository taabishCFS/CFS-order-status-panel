import { deliveryOf, expectedOf } from '../../extensions/cfs-order-status/src/lineInfo';
import { labelFor } from '../../extensions/cfs-order-status/src/statuses';
import { buildLog } from './activity';

const money = (m) => (m ? `${m.currency} ${m.amount}` : 'Unavailable');
const dmy = (iso) => (iso ? iso.split('-').reverse().join('/') : 'Not set');
const when = (iso) => new Date(iso).toLocaleString('en-GB');
const Row = ({ label, value, strong }) => (
  <s-stack direction="inline" gap="base" justifyContent="space-between">
    <s-text type={strong ? 'strong' : undefined}>{label}</s-text>
    <s-text type={strong ? 'strong' : undefined}>{value}</s-text>
  </s-stack>
);
const Lines = ({ lines }) => (lines?.length ? lines.map((l, i) => <div key={i}>{l}</div>) : <s-text color="subdued">Not available</s-text>);

// An order that belongs to another linked store, shown for looking at only: the customer, the items with their status and dates, the
// totals and the history. The working boxes (status, delivery, refund, emails, notes ...) are not drawn here, because they would act on
// the store the app is open in, not on the order's own store.
export default function ForeignOrderView({ detail, customer, store, notice, loading, reload }) {
  const { state, lines } = detail;
  const log = buildLog(state.history, [], (target) => lines.find((l) => l.id === target)?.title ?? 'Removed line');
  return (
    <s-page inlineSize="large" heading={detail.name}>
      <s-button slot="secondary-actions" href="/">Orders</s-button>
      <s-button slot="secondary-actions" href="/dashboard">Dashboard</s-button>
      <s-button slot="primary-action" onClick={reload} loading={loading || undefined}>Refresh</s-button>
      <s-banner tone="info" heading={`This order belongs to ${store}`}>You can look at it here. It can be changed from that store's own app, until working other stores' orders from here is switched on.</s-banner>
      {notice && <s-banner tone={notice.tone}>{notice.text}</s-banner>}

      <s-section heading="Customer">
        {!customer || customer.restricted ? <s-text color="subdued">Customer details are not available.</s-text> : (
          <s-stack direction="block" gap="small">
            <s-text>{customer.email ?? 'No email'}{customer.phone ? ` · ${customer.phone}` : ''}</s-text>
            <s-stack direction="inline" gap="large">
              <div><s-text type="strong">Billing</s-text><Lines lines={customer.billing} /></div>
              <div><s-text type="strong">Shipping</s-text><Lines lines={customer.shipping} /></div>
              <div><s-text type="strong">Payment</s-text><div>{customer.info.payment || 'Not available'}</div>{customer.info.source && <div>Source: {customer.info.source}</div>}</div>
            </s-stack>
          </s-stack>
        )}
      </s-section>

      <s-section heading="Items" padding="none">
        <s-table>
          <s-table-header-row>
            <s-table-header listSlot="primary">Product</s-table-header>
            <s-table-header>SKU</s-table-header>
            <s-table-header format="numeric">Qty</s-table-header>
            <s-table-header format="numeric">Unit price</s-table-header>
            <s-table-header>Expected date</s-table-header>
            <s-table-header>Delivery</s-table-header>
            <s-table-header>Line status</s-table-header>
            <s-table-header format="numeric">Final price</s-table-header>
          </s-table-header-row>
          <s-table-body>
            {lines.map((l) => (
              <s-table-row key={l.id}>
                <s-table-cell>{l.title}{l.variantTitle ? ` (${l.variantTitle})` : ''}</s-table-cell>
                <s-table-cell>{l.sku || 'Unavailable'}</s-table-cell>
                <s-table-cell>{l.quantity}</s-table-cell>
                <s-table-cell>{money(l.unit)}</s-table-cell>
                <s-table-cell>{dmy(expectedOf(state, l.id))}</s-table-cell>
                <s-table-cell>{deliveryOf(state, l.id) === 'confirmed' ? 'Confirmed' : deliveryOf(state, l.id) === 'declined' ? 'Declined' : 'Not set'}</s-table-cell>
                <s-table-cell>{state.lines[l.id] ? labelFor(state.lines[l.id].statusId) : 'Not set'}</s-table-cell>
                <s-table-cell>{money(l.final)}</s-table-cell>
              </s-table-row>
            ))}
          </s-table-body>
        </s-table>
      </s-section>

      <s-section heading="Totals">
        <s-stack direction="block" gap="small-300">
          <Row label="Subtotal" value={money(detail.totals.subtotal)} />
          {detail.breakdown.delivery.map((d, i) => <Row key={i} label={d.title} value={Number(d.price.amount) === 0 ? 'Free' : money(d.price)} />)}
          <Row strong label="Grand total" value={money(detail.totals.total)} />
          <Row label="Paid" value={money(detail.breakdown.paid)} />
          <Row label="Balance" value={money(detail.breakdown.balance)} />
        </s-stack>
      </s-section>

      <s-section heading={`History (${log.length})`}>
        {log.length === 0 ? <s-text>No activity yet.</s-text> : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead><tr><th align="left">Date</th><th align="left">By</th><th align="left">Type</th><th align="left">Update</th></tr></thead>
            <tbody>{log.slice(0, 20).map((r) => <tr key={r.id}><td>{when(r.at)}</td><td>{r.by}</td><td>{r.type}</td><td>{r.lines.map((t, i) => <div key={i}>{t}</div>)}</td></tr>)}</tbody>
          </table>
        )}
      </s-section>
    </s-page>
  );
}
