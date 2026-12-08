import { useState } from 'react';
import AccountsSection from './AccountsSection.jsx';
import DeliverySection from './DeliverySection.jsx';
import ProductSection from './ProductSection.jsx';

// The legacy button bars under the items table: Delivery Confirm, Delivery Not Confirm and Add To Accounts on the first bar;
// Replacement and Add New Product on the grey bar. The first three act on the ticked items. Replacement (one ticked item) and
// Add New Product open the Brand, Range, Product, Qty and Update list on the same bar.
export default function ItemActionsBar({ orderId, id, lines, picked, writer, verified, reload, setNotice, emails }) {
  const [panel, setPanel] = useState(null); // null, 'replace' or 'add'
  const toggle = (which) => setPanel((p) => (p === which ? null : which));
  return (
    <div className="cfs-actions">
      <div className="cfs-bar cfs-bar-white">
        <DeliverySection bar orderId={orderId} picked={picked} writer={writer} setNotice={setNotice} emails={emails} />
        <AccountsSection bar picked={picked} setNotice={setNotice} />
        {picked.length === 0 && <s-text color="subdued">Tick an item in the table above to use these buttons.</s-text>}
      </div>
      <div className="cfs-bar cfs-bar-grey">
        <button type="button" className="cfs-btn cfs-red" disabled={picked.length !== 1} title={picked.length === 1 ? undefined : 'Tick exactly one item to replace'} onClick={() => toggle('replace')}>Replacement</button>
        <button type="button" className="cfs-btn cfs-navy" onClick={() => toggle('add')}>Add New Product</button>
        {panel && (
          <ProductSection key={panel} mode={panel} id={id} lines={lines} picked={picked} writer={writer} verified={verified} reload={reload} setNotice={setNotice} onClose={() => setPanel(null)} />
        )}
      </div>
    </div>
  );
}
