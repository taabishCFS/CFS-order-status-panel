// A button in the legacy admin's look: small caps text on navy, red, amber or grey. Pressing shows a spinner on this button only.
export const BTN_CSS = `
.cfs-btn { font-family: inherit; font-weight: 700; font-size: 11px; line-height: 1; text-transform: uppercase; letter-spacing: .02em; color: #fff; border: 1px solid transparent; border-radius: 4px; padding: 10px 14px; cursor: pointer; position: relative; }
.cfs-btn:disabled { opacity: .45; cursor: not-allowed; }
.cfs-btn.cfs-busy { cursor: progress; }
.cfs-btn.cfs-busy::after { content: ""; display: inline-block; width: 9px; height: 9px; margin-left: 8px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; vertical-align: -1px; animation: cfs-spin .7s linear infinite; }
@keyframes cfs-spin { to { transform: rotate(360deg); } }
.cfs-navy { background: #2f4560; border-color: #2a3e56; }
.cfs-red { background: #b9444f; border-color: #9e3943; }
.cfs-amber { background: #f3d98b; border-color: #e0bf63; color: #5b4a1a; }
.cfs-grey { background: #e4e7eb; border-color: #c9ced6; color: #2f3b4a; }
`;

export default function LegacyButton({ tone = 'navy', loading, disabled, onClick, children, type = 'button' }) {
  return (
    <button type={type} className={`cfs-btn cfs-${tone}${loading ? ' cfs-busy' : ''}`} disabled={Boolean(disabled) || Boolean(loading)} aria-busy={loading ? 'true' : undefined} onClick={onClick}>
      {children}
    </button>
  );
}
