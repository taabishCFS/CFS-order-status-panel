// The legacy admin's list toolbar: one compact row of plain fields and buttons on a tinted band (instead of stacked Polaris fields).
export const BAR_CSS = `
.cfs-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; padding: 10px 12px; font-size: 12px; color: #1f2933; }
.cfs-bar + .cfs-bar { border-top: 1px solid #dde3ea; }
.cfs-band { background: #eef2f7; }
.cfs-barwrap { background: #fff; border: 1px solid #dde3ea; border-radius: 8px; margin-bottom: 12px; overflow: hidden; }
.cfs-bar label.cfs-lab { font-weight: 700; font-size: 13px; }
.cfs-bar select, .cfs-bar input[type=date], .cfs-bar input[type=search], .cfs-bar input[type=text] { height: 30px; border: 1px solid #c9ced6; border-radius: 4px; background: #fff; font: inherit; font-size: 12px; padding: 0 8px; color: #1f2933; }
.cfs-bar select { min-width: 150px; max-width: 240px; }
.cfs-bar input[type=search], .cfs-bar input.cfs-wide { width: 260px; }
.cfs-bar .cfs-grow { flex: 1 1 auto; }
.cfs-bar .cfs-count { font-size: 13px; }
.cfs-bar .cfs-pill { background: #e4e7eb; border-radius: 4px; padding: 3px 8px; font-size: 12px; }
.cfs-bar .cfs-chk { display: inline-flex; align-items: center; gap: 5px; }
.cfs-bar .cfs-sel { font-weight: 700; }
.cfs-bar .cfs-stat b { font-weight: 700; margin-right: 3px; }
.cfs-bar .cfs-stat { margin-right: 12px; }
.cfs-bar .cfs-hint { color: #6b7785; }
`;

export function LegacyBarCss() {
  return <style>{BAR_CSS}</style>;
}
