// A button in the legacy admin's look: small caps text on navy, red, amber or grey. Pressing shows a spinner on this button only.
export const BTN_CSS = `
.cfs-btn { font-family: inherit; font-weight: 700; font-size: 11px; line-height: 1; text-transform: uppercase; letter-spacing: .02em; color: #fff; border: 1px solid transparent; border-radius: 4px; padding: 10px 14px; cursor: pointer; position: relative; align-self: flex-start; justify-self: start; width: fit-content; max-width: 100%; }
.cfs-btn:disabled { opacity: .45; cursor: not-allowed; }
.cfs-btn.cfs-busy { cursor: progress; }
.cfs-btn.cfs-busy::after { content: ""; display: inline-block; width: 9px; height: 9px; margin-left: 8px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; vertical-align: -1px; animation: cfs-spin .7s linear infinite; }
input[type=file].cfs-file { font: inherit; font-size: 12px; max-width: 100%; }
input[type=file].cfs-file::file-selector-button { font-family: inherit; font-weight: 700; font-size: 11px; text-transform: uppercase; letter-spacing: .02em; color: #fff; background: #2f4560; border: 1px solid #2a3e56; border-radius: 4px; padding: 10px 14px; margin-right: 10px; cursor: pointer; }
@keyframes cfs-spin { to { transform: rotate(360deg); } }
.cfs-navy { background: #2f4560; border-color: #2a3e56; }
.cfs-red { background: #b9444f; border-color: #9e3943; }
.cfs-green { background: #2e7d46; border-color: #276a3b; }
.cfs-amber { background: #f3d98b; border-color: #e0bf63; color: #5b4a1a; }
.cfs-grey { background: #e4e7eb; border-color: #c9ced6; color: #2f3b4a; }
`;

// The look is added to the page once, the first time any button draws (the staff pages draw only in the browser).
function ensureStyle() {
  if (typeof document === 'undefined' || document.getElementById('cfs-btn-css')) return;
  const el = document.createElement('style');
  el.id = 'cfs-btn-css';
  el.textContent = BTN_CSS;
  document.head.appendChild(el);
}

export default function LegacyButton({ tone = 'navy', loading, disabled, onClick, children, type = 'button', href, target, accessibilityLabel, title }) {
  ensureStyle();
  const cls = `cfs-btn cfs-${tone}${loading ? ' cfs-busy' : ''}`;
  // A navigation button: the link keeps Shopify's in-app routing; the span carries the look.
  if (href) return <s-link href={href} target={target} accessibilityLabel={accessibilityLabel}><span className={cls}>{children}</span></s-link>;
  return (
    <button type={type} className={cls} disabled={Boolean(disabled) || Boolean(loading)} aria-busy={loading ? 'true' : undefined} aria-label={accessibilityLabel} title={title} onClick={onClick}>
      {children}
    </button>
  );
}
