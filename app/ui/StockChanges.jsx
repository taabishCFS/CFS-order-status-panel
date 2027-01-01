// What a stock list would change in one store (the Stock update preview), shared by the Stock update and Stock mail pages.
const show = (v) => (v === null || v === undefined || v === '' ? '—' : String(v));

export default function Changes({ store }) {
  const c = store.counts;
  return (
    <s-stack gap="small-200">
      <s-text>
        <b>{c.matched}</b> of {c.variants} Shopify variants are in the list. <b>{c.changed}</b> will change, {c.unchanged} already match
        {c.orderAheadKept ? `, ${c.orderAheadKept} kept as order-ahead (quantity 5)` : ''}{c.orderAheadEnded ? `, ${c.orderAheadEnded} order-ahead switched off` : ''}. The list has {c.listRows} rows; matched on {store.matchKey === 'variantCode' ? 'the variant code' : store.matchKey === 'productCode' ? 'the product code' : 'the SKU'}.
      </s-text>
      {store.changes.length > 0 && (
        <div className="cfs-tblwrap">
          <table className="cfs-tbl">
            <thead><tr><th>SKU</th><th>Product</th><th>Code</th><th>Quantity</th><th>Status</th><th>Due date</th><th>Delivery time</th></tr></thead>
            <tbody>
              {store.changes.map((r) => (
                <tr key={r.variantId}>
                  <td>{r.sku}</td><td>{r.title}</td><td>{r.code}</td>
                  <td>{r.before.qty} → {show(r.qty)}</td>
                  <td>{show(r.before.status)} → {r.status}</td>
                  <td>{show(r.before.dueDate)} → {r.dueDate}</td>
                  <td>{show(r.before.delivery)} → {show(r.delivery ?? r.before.delivery)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {c.changed > store.changes.length && <s-text color="subdued">Showing the first {store.changes.length} of {c.changed} changes.</s-text>}
      {c.notInList > 0 && (
        <details>
          <summary><b>{c.notInList}</b> Shopify variants are not in the supplier's list (missing)</summary>
          <div className="cfs-tblwrap"><table className="cfs-tbl"><thead><tr><th>SKU</th><th>Product</th><th>Code</th><th>Note</th></tr></thead>
            <tbody>{store.notInList.map((r, i) => <tr key={i}><td>{r.sku}</td><td>{r.title}</td><td>{show(r.code)}</td><td>{r.reason}</td></tr>)}</tbody></table></div>
        </details>
      )}
      {c.notInShopify > 0 && (
        <details>
          <summary><b>{c.notInShopify}</b> rows of the list have no product in this store (extra)</summary>
          <div className="cfs-tblwrap"><table className="cfs-tbl"><thead><tr><th>Code</th><th>On hand</th><th>Status</th></tr></thead>
            <tbody>{store.notInShopify.map((r, i) => <tr key={i}><td>{r.code}</td><td>{show(r.onHand)}</td><td>{show(r.status)}</td></tr>)}</tbody></table></div>
        </details>
      )}
      {c.skipped > 0 && (
        <details>
          <summary>{c.skipped} variants skipped</summary>
          {store.skipped.map((r, i) => <div key={i}>{r.sku} {r.title}: {r.reason}</div>)}
        </details>
      )}
    </s-stack>
  );
}
