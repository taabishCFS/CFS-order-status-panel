import { useState } from 'react';
import { PERIODS, containerVendorLink } from './containerReport';

const CSS = `
.cfs-cr { min-height: 70vh; display: flex; align-items: center; justify-content: center; padding: 24px 12px; background: radial-gradient(1100px 500px at 15% -10%, #fbf3e8 0%, transparent 60%), #f3ede4; border-radius: 12px; }
.cfs-cr-panel { width: 100%; max-width: 460px; background: #fffdfa; border: 1px solid #e4d9c8; border-radius: 14px; box-shadow: 0 1px 2px rgba(43,38,34,.04), 0 18px 40px -20px rgba(43,38,34,.25); overflow: hidden; color: #2b2622; font-family: -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
.cfs-cr-head { padding: 26px 30px 18px; border-bottom: 1px solid #e4d9c8; display: flex; align-items: center; gap: 14px; }
.cfs-cr-logo { background: #000; color: #fff; border-radius: 8px; padding: 6px 14px; font: 700 22px Georgia, serif; letter-spacing: .02em; }
.cfs-cr-div { width: 1px; height: 28px; background: #e4d9c8; }
.cfs-cr-title { font-size: 14px; line-height: 1.35; color: #8c7f6f; }
.cfs-cr-title strong { display: block; font-size: 15px; color: #2b2622; font-weight: 600; }
.cfs-cr-body { padding: 24px 30px 28px; }
.cfs-cr-label { font-size: 11px; font-weight: 600; letter-spacing: .02em; color: #8c7f6f; margin: 0 0 10px; }
.cfs-cr-presets { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 22px; }
.cfs-cr-pill { padding: 10px 8px; border: 1px solid #e4d9c8; border-radius: 8px; font: inherit; font-size: 13px; color: #2b2622; background: #fff; cursor: pointer; }
.cfs-cr-pill.on { border-color: #8a4b2e; background: #8a4b2e; color: #fff; }
.cfs-cr-row { display: flex; gap: 12px; margin-bottom: 8px; }
.cfs-cr-row > div { flex: 1; }
.cfs-cr-row label { display: block; font-size: 11px; font-weight: 600; color: #8c7f6f; margin-bottom: 6px; }
.cfs-cr-row input { width: 100%; box-sizing: border-box; padding: 9px 10px; border: 1px solid #e4d9c8; border-radius: 8px; font-size: 14px; background: #fff; }
.cfs-cr-go { margin-top: 20px; width: 100%; padding: 12px; background: #8a4b2e; color: #fff; border: 0; border-radius: 8px; font-size: 14px; font-weight: 600; cursor: pointer; }
.cfs-cr-go:hover { background: #6e3a22; } .cfs-cr-go:disabled { opacity: .6; cursor: progress; }
.cfs-cr-err { color: #a4392a; font-size: 12.5px; margin-top: 10px; }
.cfs-cr-ok { font-size: 13px; margin-top: 12px; } .cfs-cr-ok a { color: #8a4b2e; font-weight: 600; }
`;

// Container by Vendor: the page behind the XLSX Sheet link of the old Container Items list.
export default function ContainerReportPage() {
  const [preset, setPreset] = useState('last_6_months');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [link, setLink] = useState(null);

  async function download(e) {
    e.preventDefault();
    setError(null);
    setLink(null);
    if (preset === 'custom' && (!start || !end)) { setError('Please choose both dates.'); return; }
    setBusy(true);
    const res = await containerVendorLink(preset, start, end);
    setBusy(false);
    if (!res.ok) { setError(res.message); return; }
    setLink(res);
    window.open(res.url, '_blank', 'noopener');
  }

  return (
    <s-page inlineSize="large" heading="Container by Vendor">
      <s-button slot="secondary-actions" href="/containers">Container Items</s-button>
      <style>{CSS}</style>
      <div className="cfs-cr">
        <form className="cfs-cr-panel" onSubmit={download}>
          <div className="cfs-cr-head">
            <span className="cfs-cr-logo">cfs</span>
            <span className="cfs-cr-div" />
            <div className="cfs-cr-title"><strong>Container by Vendor</strong>Export report for a date range</div>
          </div>
          <div className="cfs-cr-body">
            <p className="cfs-cr-label">Period</p>
            <div className="cfs-cr-presets">
              {PERIODS.map((p) => (
                <button type="button" key={p.value} className={`cfs-cr-pill${preset === p.value ? ' on' : ''}`} aria-pressed={preset === p.value} onClick={() => setPreset(p.value)}>{p.label}</button>
              ))}
            </div>
            {preset === 'custom' && (
              <div className="cfs-cr-row">
                <div><label htmlFor="cr-from">From</label><input id="cr-from" type="date" value={start} onChange={(e) => setStart(e.target.value)} /></div>
                <div><label htmlFor="cr-to">To</label><input id="cr-to" type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></div>
              </div>
            )}
            <button type="submit" className="cfs-cr-go" disabled={busy}>{busy ? 'Preparing…' : 'Download XLSX'}</button>
            {error && <div className="cfs-cr-err">{error}</div>}
            {link && <div className="cfs-cr-ok">Your file is ready (the link works for 5 minutes): <a href={link.url} target="_blank" rel="noopener noreferrer">{link.filename}</a></div>}
          </div>
        </form>
      </div>
    </s-page>
  );
}
