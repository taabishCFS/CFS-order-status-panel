import { useState } from 'react';
import { money, otherTransactions, paymentRows, safeUrl } from './paymentDetails';

const CSS = `
.cfs-pay-link { background: none; border: 0; padding: 0; color: #1f4f8f; text-decoration: underline; cursor: pointer; font: inherit; text-align: left; }
.cfs-pay-back { position: fixed; inset: 0; background: rgba(20,24,30,.55); z-index: 9999; display: flex; align-items: flex-start; justify-content: center; padding: 50px 16px; overflow: auto; }
.cfs-pay-box { position: relative; background: #fff; border-radius: 10px; width: min(1000px, 100%); padding: 16px; box-shadow: 0 10px 40px rgba(0,0,0,.35); }
.cfs-pay-close { position: absolute; top: -14px; right: -14px; width: 30px; height: 30px; border-radius: 4px; border: 0; background: #3a3a3a; color: #fff; cursor: pointer; }
.cfs-pay-table { width: 100%; border-collapse: collapse; font-size: 13px; border: 1px solid #ddd; }
.cfs-pay-table td { border: 1px solid #ddd; padding: 10px 12px; vertical-align: top; word-break: break-word; }
.cfs-pay-table td:first-child { width: 32%; }
.cfs-pay-good { color: #0a7d1d; font-weight: 700; } .cfs-pay-bad { color: #b00020; font-weight: 700; } .cfs-pay-warn { color: #a05a00; font-weight: 700; }
.cfs-pay-h { color: #c4123f; font-weight: 700; margin: 16px 0 6px; }
.cfs-pay-url { font-size: 13px; word-break: break-all; }
`;

const when = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString('en-GB'); };

function Url({ label, url }) {
  const href = safeUrl(url);
  return (
    <div style={{ marginTop: 10 }}>
      <div className="cfs-pay-h">{label}</div>
      <div className="cfs-pay-url">{href ? <a href={href} target="_blank" rel="noopener noreferrer">{url}</a> : (url || 'Not recorded')}</div>
    </div>
  );
}

// The payment method in Order information. Clicking it opens the legacy-style payment details pop-up.
export default function PaymentDetailsLink({ label, info }) {
  const [open, setOpen] = useState(false);
  if (!label) return null;
  const rows = paymentRows(info);
  const others = otherTransactions(info.transactions);
  return (
    <>
      <style>{CSS}</style>
      <button type="button" className="cfs-pay-link" onClick={() => setOpen(true)}>{label}</button>
      {open && (
        <div className="cfs-pay-back" onClick={() => setOpen(false)}>
          <div className="cfs-pay-box" role="dialog" aria-label="Payment details" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="cfs-pay-close" aria-label="Close" onClick={() => setOpen(false)}>✖</button>
            <table className="cfs-pay-table">
              <tbody>
                {rows.map((r, i) => (
                  <tr key={`${r.label}-${i}`}>
                    <td>{r.label}</td>
                    <td className={r.tone ? `cfs-pay-${r.tone}` : undefined}>{r.label === 'Timestamp' ? when(r.value) : r.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {others.length > 0 && (
              <>
                <div className="cfs-pay-h">Other transactions on this order</div>
                <table className="cfs-pay-table">
                  <tbody>
                    {others.map((t) => (
                      <tr key={t.id}><td>{t.kind} · {t.formattedGateway || t.gateway || ''}</td><td>{t.status} · {money(Number(t.amount), t.currency)} · {when(t.processedAt ?? t.createdAt)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
            <Url label="Referrer URL" url={info.referrerUrl} />
            <Url label="Landing URL" url={info.landingPage} />
          </div>
        </div>
      )}
    </>
  );
}
