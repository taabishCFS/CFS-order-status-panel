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
.cfs-pills { display: inline-flex; gap: 8px; flex-wrap: wrap; }
.cfs-pill-b { border: 1px solid #c9ced6; background: #fff; color: #1f2933; border-radius: 999px; padding: 7px 14px; font: inherit; font-size: 12px; font-weight: 700; letter-spacing: .02em; cursor: pointer; text-transform: uppercase; }
.cfs-cell { width: 100%; min-width: 64px; padding: 3px 5px; font-size: 12.5px; border: 1px solid #b9c2cc; border-radius: 3px; box-sizing: border-box; }
.cfs-cell.wide { min-width: 160px; }
.cfs-alloc { display: flex; flex-direction: column; gap: 4px; margin-top: 4px; min-width: 170px; }
.cfs-inline { display: inline-flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.cfs-x { border: 0; background: none; color: #d00; cursor: pointer; font-size: 13px; padding: 0 0 0 4px; }
.cfs-x:disabled { opacity: .5; cursor: default; }
.cfs-pill-b.on { background: #0f4c5c; border-color: #0f4c5c; color: #fff; }
.cfs-pill-b.warm { background: #c25e00; border-color: #c25e00; color: #fff; }
.cfs-pill-b.on:not(.warm) { box-shadow: none; }
.cfs-pill-b.on.warm { box-shadow: inset 0 0 0 2px #fff, 0 0 0 2px #c25e00; }
.cfs-tblwrap { overflow-x: auto; border: 1px solid #dde3ea; border-radius: 8px; background: #fff; margin-bottom: 12px; }
table.cfs-tbl { width: 100%; border-collapse: collapse; font-size: 12px; color: #1f2933; }
table.cfs-tbl th { background: #eef2f7; text-align: left; font-weight: 700; padding: 11px 10px; border-bottom: 1px solid #dde3ea; border-right: 1px solid #dde3ea; white-space: nowrap; }
table.cfs-tbl td { padding: 10px; border-bottom: 1px solid #e6ebf1; border-right: 1px solid #eef2f7; vertical-align: middle; }
table.cfs-tbl tr:last-child td { border-bottom: 0; }
table.cfs-tbl .num { text-align: right; white-space: nowrap; }
table.cfs-tbl .ctr { text-align: center; }
table.cfs-tbl .rid { color: #c4123f; font-size: 11px; }
table.cfs-tbl .green { color: #0a7d1d; font-weight: 700; }
table.cfs-tbl .red { color: #c4123f; font-weight: 700; }
table.cfs-tbl .orange { color: #c25e00; font-weight: 700; }
table.cfs-tbl .small { font-size: 11px; color: #52606d; }
table.cfs-tbl a { color: #1f4f8f; }
`;

export function LegacyBarCss() {
  return <style>{BAR_CSS}</style>;
}
