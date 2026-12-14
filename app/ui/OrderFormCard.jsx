// One supplier ORDER FORM, laid out like the old orderProcess.php page: Order To / Order From / Deliver To, the items, the note.
import { useId } from 'react';

const CSS = `
.cfs-of { background: #fff; border: 1px solid #dfe3e8; border-radius: 6px; overflow: hidden; margin-bottom: 18px; font-size: 13px; color: #1f2933; }
.cfs-of-logo { background: #4d403a; text-align: center; padding: 14px; min-height: 40px; }
.cfs-of-logo img { max-height: 54px; max-width: 80%; }
.cfs-of-bar { display: flex; justify-content: space-between; background: #edf1f6; padding: 8px 14px; font-size: 12.5px; }
.cfs-of-ref { color: #c0222f; font-weight: 700; }
.cfs-of h3 { text-align: center; margin: 16px 0 12px; font-size: 20px; }
.cfs-of-boxes { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; padding: 0 14px; }
.cfs-of-box { border: 1px solid #dfe3e8; border-radius: 6px; padding: 10px 12px; line-height: 1.5; background: #fff; }
.cfs-of-box small { display: block; color: #6b7280; letter-spacing: .03em; text-transform: uppercase; font-size: 11px; margin-bottom: 4px; }
.cfs-of-box a, .cfs-of-link { color: #1d4ed8; }
.cfs-of h4 { margin: 14px 14px 6px; font-size: 15px; }
.cfs-of table { width: calc(100% - 28px); margin: 0 14px; border-collapse: collapse; border: 1px solid #dfe3e8; }
.cfs-of th { background: #e6ecf5; text-align: left; padding: 8px 10px; font-size: 12.5px; border: 1px solid #dfe3e8; }
.cfs-of td { padding: 8px 10px; border: 1px solid #dfe3e8; vertical-align: top; }
.cfs-of td.cfs-of-code { font-weight: 700; }
.cfs-of td.cfs-of-qty, .cfs-of th.cfs-of-qty { color: #b45309; text-align: left; }
.cfs-of-note { margin: 14px; padding: 10px 14px; border: 1px solid #dfe3e8; border-radius: 6px; background: #f8fafc; }
.cfs-of-note ul { margin: 6px 0 0; padding-left: 18px; line-height: 1.6; }
`;

const when = (iso) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Europe/London', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const dash = (v) => (v && String(v).trim() ? v : '---');
const lines = (text) => String(text ?? '').split(/\r?\n|,\s*(?=\S)/).map((l) => l.trim()).filter(Boolean);

export default function OrderFormCard({ form }) {
  const id = useId();
  const showItem = form.lines.some((l) => l.item);
  return (
    <div className="cfs-of" aria-labelledby={id}>
      <style>{CSS}</style>
      <div className="cfs-of-logo">{form.logoUrl ? <img src={form.logoUrl} alt="" /> : null}</div>
      <div className="cfs-of-bar">
        <span>Date: <b>{when(form.date)}</b></span>
        <span>Order Ref No: <span className="cfs-of-ref">{form.orderName}</span></span>
      </div>
      <h3 id={id}>ORDER FORM</h3>
      <div className="cfs-of-boxes">
        <div className="cfs-of-box">
          <small>Order to</small>
          <b>{form.orderTo.name}</b>
          {lines(form.orderTo.address).map((l, i) => <div key={i}>{l}</div>)}
          {form.orderTo.email && <div><span className="cfs-of-link">{form.orderTo.email}</span></div>}
        </div>
        <div className="cfs-of-box">
          <small>Order from</small>
          <b>{form.orderFrom.name}</b>
          <div>{form.orderFrom.address}</div>
          {form.orderFrom.phone && <div><span className="cfs-of-link">{form.orderFrom.phone}</span></div>}
          {form.orderFrom.email && <div><span className="cfs-of-link">{form.orderFrom.email}</span></div>}
        </div>
        <div className="cfs-of-box">
          <small>Deliver to</small>
          <b>{form.deliverTo.name}</b>
          {String(form.deliverTo.address ?? '').split('\n').map((l, i) => <div key={i}>{l}</div>)}
        </div>
      </div>
      <h4>Order Details</h4>
      <table>
        <thead>
          <tr>{showItem && <th>Item</th>}<th>Code</th><th>Size</th><th>Color/Finish</th><th className="cfs-of-qty">Qty</th></tr>
        </thead>
        <tbody>
          {form.lines.map((l, i) => (
            <tr key={i}>
              {showItem && <td>{l.item}</td>}
              <td className="cfs-of-code">{dash(l.code)}</td>
              <td>{dash(l.size)}</td>
              <td>{dash(l.finish)}</td>
              <td className="cfs-of-qty">{l.qty}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="cfs-of-note">
        <b>Note</b>
        <ul>
          <li>Please confirm by written email receipt of this order form.</li>
          <li>If the product orders are discontinued or if you find a discrepancy in our cost price or product code, please email us your updated price list and product details.</li>
          {form.serviceEmail && <li>We want all Order Confirmations and queries related to orders sent to: <b>{form.serviceEmail}</b></li>}
        </ul>
      </div>
    </div>
  );
}
