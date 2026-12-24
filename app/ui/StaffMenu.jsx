import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { DASHBOARD_GROUPS } from './dashboard';

// The menu bar shown at the top of every staff page, like the old CFS admin's header: Dashboard, then one drop-down per group
// of screens, so staff can go from page to page without returning to the Dashboard. It is built from the Dashboard's own list,
// so a new screen added there appears here too.
const ORDER = ['Orders', 'Stock', 'Delivery', 'Accounts', 'Downloads', 'Support', 'Settings'];
const GROUPS = ORDER.map((h) => DASHBOARD_GROUPS.find((g) => g.heading === h)).filter(Boolean);

const CSS = `
.cfs-menu { position: sticky; top: 0; z-index: 50; display: flex; flex-wrap: wrap; align-items: center; gap: 2px 4px; padding: 6px 12px; background: #fff; border-bottom: 1px solid #dde3ea; font-size: 14px; font-family: Inter, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; }
.cfs-menu a, .cfs-menu button.cfs-mtop { font: inherit; font-weight: 600; color: #1f2933; text-decoration: none; background: none; border: 0; border-radius: 6px; padding: 8px 11px; cursor: pointer; }
.cfs-menu a:hover, .cfs-menu button.cfs-mtop:hover, .cfs-menu .cfs-mdrop.open > button.cfs-mtop { background: #eef2f7; }
.cfs-menu .cfs-mdrop { position: relative; }
.cfs-menu .cfs-mlist { display: none; position: absolute; left: 0; top: 100%; min-width: 250px; max-height: 70vh; overflow-y: auto; background: #fff; border: 1px solid #dde3ea; border-radius: 8px; box-shadow: 0 8px 24px rgba(20, 30, 45, .16); padding: 6px; }
.cfs-menu .cfs-mdrop.open > .cfs-mlist { display: block; }
@media (hover: hover) { .cfs-menu .cfs-mdrop:hover > .cfs-mlist { display: block; } }
.cfs-menu .cfs-mlist a { display: block; font-weight: 500; padding: 8px 10px; white-space: nowrap; }
.cfs-menu .cfs-mlist a.here { background: #e4ecf7; font-weight: 700; }
.cfs-menu .cfs-mcaret { font-size: 9px; margin-left: 5px; opacity: .7; }
`;

const same = (href, path) => (href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`));

export default function StaffMenu() {
  const [open, setOpen] = useState(null);
  const { pathname } = useLocation();
  const box = useRef(null);
  useEffect(() => setOpen(null), [pathname]);
  useEffect(() => {
    const away = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(null); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, []);
  return (
    <nav className="cfs-menu" ref={box} aria-label="Main menu">
      <style>{CSS}</style>
      <Link to="/dashboard">Dashboard</Link>
      {GROUPS.map((g) => (
        <div key={g.heading} className={`cfs-mdrop${open === g.heading ? ' open' : ''}`}>
          <button type="button" className="cfs-mtop" aria-haspopup="true" aria-expanded={open === g.heading} onClick={() => setOpen(open === g.heading ? null : g.heading)}>
            {g.heading}<span className="cfs-mcaret">▼</span>
          </button>
          <div className="cfs-mlist" role="menu">
            {g.items.map((it) => (it.external
              ? <a key={it.href} href={it.href} target="_blank" rel="noreferrer" role="menuitem">{it.title}</a>
              : <Link key={it.href} to={it.href} role="menuitem" className={same(it.href, pathname) ? 'here' : undefined}>{it.title}</Link>))}
          </div>
        </div>
      ))}
    </nav>
  );
}
