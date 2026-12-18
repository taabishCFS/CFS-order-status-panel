// Admin Login Activity (Settings): who opened the app, from where, and when they were last active.
import { callBackendResult } from './backend';

export interface LoginRow { id: string; staffId: string; name: string; store: string; ip: string; device: string; loggedInAt: string; lastSeenAt: string }
export interface LoginList { rows: LoginRow[]; total: number; page: number; pageCount: number; ps: number; users: { staffId: string; name: string }[] }
export interface LoginQuery { user: string; keyword: string; from: string; to: string; page: number; ps: number; all?: boolean }

const failure = (e: unknown) => ({ ok: false as const, message: e instanceof Error ? e.message : String(e) });
const say = (status: number, body: { error?: string; message?: string } | null) =>
  body?.error === 'no_permission' && body.message ? body.message : body?.error === 'staff_not_verified' ? 'Only a verified staff member can open this page.' : `The server answered with status ${status}.`;

export function loginQueryString(q: LoginQuery): string {
  const p = new URLSearchParams();
  if (q.user) p.set('user', q.user);
  if (q.keyword.trim()) p.set('keyword', q.keyword.trim());
  if (q.from) p.set('from', q.from);
  if (q.to) p.set('to', q.to);
  p.set('ps', String(q.ps));
  if (q.all) p.set('all', '1'); else p.set('page', String(q.page));
  return p.toString();
}

export async function loadLogins(q: LoginQuery, fetchFn: typeof fetch = fetch): Promise<{ ok: true; data: LoginList } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult(`/api/login-activity?${loginQueryString(q)}`, undefined, fetchFn);
    const b = res.body as (LoginList & { error?: string; message?: string }) | null;
    return res.ok && Array.isArray(b?.rows) ? { ok: true, data: b } : { ok: false, message: say(res.status, b) };
  } catch (e) {
    return failure(e);
  }
}

const two = (n: number) => String(n).padStart(2, '0');
/** "18/12/2026 14:05" in the browser's time. */
export function when(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** How long a visit lasted, from the first request to the last: "12 min", "1 h 5 min", or "Under a minute". */
export function visitLength(from: string, to: string): string {
  const mins = Math.round((new Date(to).getTime() - new Date(from).getTime()) / 60000);
  if (!(mins >= 1)) return 'Under a minute';
  return mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)} h${mins % 60 ? ` ${mins % 60} min` : ''}`;
}

const cell = (v: string) => (/^[=+@\-\t\r]/.test(v) ? `'${v}` : v);
const quote = (v: string) => `"${cell(v).replace(/"/g, '""')}"`;

/** The log as a CSV (the old export): who, where from, when. */
export function loginsCsv(rows: LoginRow[]): string {
  const head = ['User', 'Store', 'IP address', 'Device', 'Signed in', 'Last active', 'Visit length'];
  const lines = rows.map((r) => [r.name, r.store, r.ip, r.device, when(r.loggedInAt), when(r.lastSeenAt), visitLength(r.loggedInAt, r.lastSeenAt)].map(quote).join(','));
  return `\uFEFF${[head.map(quote).join(','), ...lines].join('\r\n')}\r\n`;
}
