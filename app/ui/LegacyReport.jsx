// The look of the legacy admin's report pages (Service Issue and its Report, Images and By Vendor versions): a grey title bar with the
// record count, pager and download icon, a white filter box, and a plain table with a pale blue header.
export const REPORT_CSS = `
.lr-title { background: #d9d9d9; border-radius: 6px; padding: 12px 18px; display: flex; flex-wrap: wrap; align-items: center; gap: 10px 28px; margin-bottom: 10px; color: #1f2933; }
.lr-title h2 { margin: 0; font-size: 22px; font-weight: 700; }
.lr-title .lr-count { font-size: 14px; }
.lr-title .lr-grow { flex: 1 1 auto; }
.lr-white { background: #fff; border-radius: 8px; padding: 10px 14px; display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; margin-bottom: 10px; font-size: 13px; color: #1f2933; }
.lr-band { background: #e4e4e4; border-radius: 6px; padding: 8px; margin-bottom: 10px; }
.lr-band .lr-white { margin-bottom: 0; }
.lr-white label.lr-lab { font-weight: 700; }
.lr-white input[type=date], .lr-white input[type=search], .lr-white input[type=text], .lr-white select { height: 34px; border: 1px solid #c9ced6; border-radius: 4px; background: #fff; font: inherit; font-size: 13px; padding: 0 8px; color: #1f2933; }
.lr-white select { min-width: 150px; max-width: 260px; }
.lr-white input[type=search] { width: 300px; max-width: 100%; }
.lr-reset { color: #e00; font-weight: 700; background: none; border: 0; cursor: pointer; font: inherit; font-weight: 700; padding: 0; }
.lr-dl { width: 40px; height: 40px; border: 0; border-radius: 6px; background: transparent; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; color: #1b7a2f; }
.lr-dl:disabled { opacity: .45; cursor: progress; }
.lr-wrap { overflow-x: auto; background: #fff; border: 1px solid #dfe6ee; margin-bottom: 14px; }
table.lr-tbl { width: 100%; border-collapse: collapse; font-size: 13px; color: #1f2933; }
table.lr-tbl th { background: #e8eef6; text-align: left; font-weight: 700; padding: 14px 12px; border: 1px solid #dfe6ee; white-space: nowrap; }
table.lr-tbl td { padding: 10px 12px; border: 1px solid #dfe6ee; vertical-align: middle; }
table.lr-tbl tbody tr:nth-child(odd) td { background: #fbfcfe; }
table.lr-tbl.lr-center td, table.lr-tbl.lr-center th.lr-c { text-align: center; }
table.lr-tbl a { color: #1f7fc2; text-decoration: none; }
table.lr-tbl td.lr-id { text-align: center; font-size: 12px; color: #1f2933; white-space: nowrap; }
.lr-pill { display: inline-block; border-radius: 5px; padding: 3px 8px; font-size: 12px; line-height: 1.3; color: #fff; background: #2a7fc1; white-space: nowrap; }
.lr-pill.grey { background: #8a9099; }
.lr-pill.orange { background: #f39c12; }
.lr-pill.red { background: #e74c3c; }
.lr-pill.green { background: #2e9e4f; }
.lr-pill.dark { background: #4a5560; }
.lr-pill.vendor { background: #dbeafe; color: #1e4f9c; font-weight: 700; }
.lr-in { width: 100%; min-width: 64px; box-sizing: border-box; border: 1px solid #c9ced6; border-radius: 4px; background: #fff; font: inherit; font-size: 13px; padding: 7px 8px; color: #1f2933; }
.lr-in:disabled { opacity: .6; }
textarea.lr-in { min-height: 62px; resize: vertical; }
.lr-thumbs { display: flex; flex-wrap: wrap; gap: 6px; }
.lr-thumbs img { width: 52px; height: 52px; object-fit: cover; border: 1px solid #c9ced6; border-radius: 4px; background: #fff; }
.lr-none { color: #9aa3ad; font-style: italic; font-size: 12px; }
`;

export function ReportCss() {
  return <style>{REPORT_CSS}</style>;
}

const ICON = (
  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3v12" /><path d="m7 11 5 5 5-5" /><path d="M4 20h16" />
  </svg>
);

/** The green download icon at the right of the title bar. */
export function DownloadIcon({ onClick, busy, label = 'Download CSV' }) {
  return <button type="button" className="lr-dl" onClick={onClick} disabled={busy || undefined} aria-busy={busy ? 'true' : undefined} aria-label={label} title={label}>{busy ? <span className="cfs-btn cfs-busy" style={{ background: 'transparent', border: 0, color: '#1b7a2f', padding: 0 }} /> : ICON}</button>;
}

/** The colour of a status pill, from its words (as the old page coloured them). */
export function pillColor(label) {
  const t = String(label ?? '').toLowerCase();
  if (t.includes('awaiting')) return 'orange';
  if (t.includes('display')) return 'grey';
  if (t.includes('sbts') || t.includes('collection') || t.includes('cancel')) return 'red';
  if (t.includes('complete') || t.includes('received')) return 'green';
  return '';
}
