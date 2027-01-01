import { useEffect, useRef, useState } from 'react';

// THE table for every new list in the app: a bordered box, a sticky header, even single-line rows, and a horizontal scroll bar ABOVE and BELOW
// the table that move together. Use it for any table that is added: <TidyTable><thead>…</thead><tbody>…</tbody></TidyTable>.
//   - put className="tt-act" on the last column's th and td to keep its buttons in view while scrolling sideways
//   - put className="tt-clip" on a td whose text may be long (it is cut with … and shows in full on hover, so give the td a title)
export const TIDY_STYLE = `
.tt-wrap { border: 1px solid #dfe3e8; border-radius: 8px; background: #fff; overflow: hidden; }
.tt-top, .tt-body { overflow-x: auto; }
.tt-top { overflow-y: hidden; height: 16px; border-bottom: 1px solid #eef0f3; }
.tt-body { overflow-y: auto; }
.tt { border-collapse: separate; border-spacing: 0; width: max-content; min-width: 100%; font-size: 13px; }
.tt th { position: sticky; top: 0; z-index: 3; background: #f6f8fa; font-weight: 700; text-align: left; padding: 10px 8px; white-space: nowrap; border-bottom: 1px solid #dfe3e8; }
.tt td { padding: 8px; vertical-align: middle; white-space: nowrap; border-bottom: 1px solid #e9ecef; background: #fff; }
.tt tr:hover td { background: #fafbfc; }
.tt .tt-clip { max-width: 240px; overflow: hidden; text-overflow: ellipsis; }
.tt .tt-act { position: sticky; right: 0; z-index: 2; box-shadow: -1px 0 0 #dfe3e8; }
.tt th.tt-act { z-index: 4; }
.tt input, .tt select { height: 30px; box-sizing: border-box; font: inherit; font-size: 13px; padding: 3px 6px; border: 1px solid #c9d1d9; border-radius: 4px; }
.tt input[type="checkbox"] { height: auto; }
`;

export default function TidyTable({ children, maxHeight = '70vh' }) {
  const top = useRef(null);
  const body = useRef(null);
  const busy = useRef(false);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = body.current;
    if (!el) return undefined;
    const measure = () => setWidth(el.scrollWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, []);
  const follow = (from, to) => () => { if (busy.current) { busy.current = false; return; } busy.current = true; to.current.scrollLeft = from.current.scrollLeft; };
  return (
    <div className="tt-wrap">
      <style>{TIDY_STYLE}</style>
      <div className="tt-top" ref={top} onScroll={follow(top, body)}><div style={{ width, height: 1 }} /></div>
      <div className="tt-body" ref={body} style={{ maxHeight }} onScroll={follow(body, top)}><table className="tt">{children}</table></div>
    </div>
  );
}
