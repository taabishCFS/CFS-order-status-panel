// The Support tickets panel (client side): list, one ticket, settings. Every call returns { ok: false, message } instead of throwing.
import { callBackendResult } from './backend';

export type Status = 'new' | 'open' | 'pending' | 'resolved' | 'closed';
export const STATUS_LABEL: Record<Status, string> = { new: 'New', open: 'Open', pending: 'Pending', resolved: 'Resolved', closed: 'Closed' };
export const STATUS_TONE: Record<Status, string> = { new: '#b42318', open: '#175cd3', pending: '#b54708', resolved: '#067647', closed: '#475467' };
export const TABS: { key: string; label: string }[] = [
  { key: 'active', label: 'To do' }, { key: 'mine', label: 'Mine' }, { key: 'unassigned', label: 'Unassigned' }, { key: 'new', label: 'New' }, { key: 'open', label: 'Open' },
  { key: 'pending', label: 'Pending' }, { key: 'resolved', label: 'Resolved' }, { key: 'closed', label: 'Closed' }, { key: 'all', label: 'All' },
  { key: 'review', label: 'Review (unsorted)' }, { key: 'flagged', label: 'Flagged (over 24 h)' }, { key: 'supplier', label: 'Supplier tickets' },
];

export interface TicketRow {
  id: string; number: number; subject: string; customerEmail: string; customerName: string; queue: 'support' | 'sales'; department: string | null;
  ownerId: string | null; ownerName: string | null; status: Status; lastMessageAt: string; lastCustomerAt: string | null; lastStaffAt: string | null; createdAt: string; waiting: boolean;
  priority: 'normal' | 'high'; assignedBy: 'auto' | 'manual'; brands: string[]; overdue: boolean; kind: 'customer' | 'supplier'; parentId: string | null;
}
export interface Person { staffId: string; name: string }
export interface DepartmentRef { name: string; queue: string }
export interface TicketList {
  rows: TicketRow[]; total: number; page: number; pageCount: number; ps: number; counts: Record<string, number>; departments: DepartmentRef[]; staff: Person[]; brands: string[]; manager: boolean;
}
export interface TicketMessage { id: string; direction: 'in' | 'out' | 'note'; fromAddr: string; toAddr: string; authorName: string | null; bodyText: string; sentAt: string }
export interface TicketOrder { orderId: string; orderShop: string; orderName: string; matchedBy: string }
export interface TicketEvent { id: string; at: string; actorName: string; kind: string; detail: string }
export interface TicketDetail {
  ticket: TicketRow & { mailbox: { address: string; name: string } | null; mergedInto: { id: string; number: number } | null }; messages: TicketMessage[]; orders: TicketOrder[]; events: TicketEvent[]; photos?: { id: string; url: string | null; filename: string; addedBy: string }[]; departments: DepartmentRef[]; staff: Person[];
  related: { parent: { id: string; number: number; subject: string } | null; suppliers: { id: string; number: number; subject: string; status: Status; brand: string }[] };
}
export interface TicketQuery { tab: string; queue: string; department: string; brand: string; owner: string; q: string; page: number; ps: number }
export interface MailboxRow { id: string; address: string; name: string; queue: string; defaultDepartment: string | null; connection: string; active: boolean; lastPolledAt: string | null; teamName?: string }
export interface DepartmentRow { id: string; name: string; queue: string; keywords: string[]; staffIds: string[]; active: boolean }
export interface RuleRow { id: string; kind: 'sender' | 'subject'; pattern: string; note: string }
export interface SignaturePicture { src: string; href: string; alt: string; width: number | null; height: number | null }
export interface SignatureDetails { company: string; phone: string; web: string; address: string; hours: string; disclaimer: string; social: SignaturePicture[]; badges: SignaturePicture[] }
export interface ReplyTemplate { id: string; name: string; text: string }
export interface SupportSettings { mailboxes: MailboxRow[]; departments: DepartmentRow[]; staff: Person[]; rules: RuleRow[]; alertTo: string; replyTemplates?: ReplyTemplate[]; signature?: SignatureDetails }
export interface OrderTicket { customerName: string; customerEmail: string; mailbox: string | null; kind: 'customer' | 'supplier'; id: string; number: number; subject: string; status: Status; department: string | null; ownerName: string | null; priority: string; overdue: boolean; messages: { id: string; direction: 'in' | 'out' | 'note'; authorName: string | null; fromAddr: string; bodyText: string; sentAt: string }[] }

const EXPLAIN: Record<string, string> = {
  staff_not_verified: 'Only a verified staff member can do this.',
  bad_request: 'Some details are missing or not valid.',
  bad_picture: 'Each picture needs a link starting with https://.',
  template_incomplete: 'Each ready-made reply needs a name and its text.',
  bad_email: 'Enter the customer\'s email address.',
  email_off: 'Email is switched off on the server, so nothing was sent.',
  test_mode: 'Email is in test mode: this address is not on the test list, so nothing was sent.',
  photos_needed: 'Add at least one photo before saving this ticket.',
  bad_photo: 'A photo was not uploaded properly. Add it again.',
  too_many_photos: 'Add at most 8 photos.',
  no_mailbox: 'Choose a mailbox.',
  no_ticket: 'That ticket no longer exists.',
  no_order: 'No order with that number was found.',
  no_department: 'That department does not exist.',
  no_staff: 'That person is not on the staff list yet.',
  too_many: 'There are too many rules. Remove some first.',
  name_taken: 'That name or address is already used.',
  same_ticket: 'A ticket cannot be merged into itself.',
  already_merged: 'One of the tickets is already merged into another.',
  no_rule: 'That rule no longer exists.',
  forbidden: 'Only a manager can see this tab.',
  gmail_not_configured: 'Gmail is not set up on the server yet (see docs/gmail-setup.md).',
  not_connected: 'That mailbox is not connected.',
  invalid_grant: 'Google no longer accepts the saved sign-in. Press Reconnect Gmail.',
  gmail: 'Gmail did not answer. Try again in a minute.',
};
const say = (status: number, body: { error?: string; message?: string } | null) =>
  (['no_permission', 'gmail', 'test_mode'].includes(body?.error ?? '') && body?.message) || (body?.error && EXPLAIN[body.error]) || `The server answered with status ${status}.`;
const failure = (e: unknown) => ({ ok: false as const, message: e instanceof Error ? e.message : String(e) });

type Result<T> = Promise<{ ok: true; data: T } | { ok: false; message: string }>;
const get = async <T,>(path: string, ok: (b: any) => boolean, fetchFn: typeof fetch): Result<T> => {
  try {
    const res = await callBackendResult(path, undefined, fetchFn);
    const b = res.body as (T & { error?: string; message?: string }) | null;
    return res.ok && b && ok(b) ? { ok: true, data: b as T } : { ok: false, message: say(res.status, b) };
  } catch (e) { return failure(e); }
};
const post = async (path: string, body: unknown, fetchFn: typeof fetch): Promise<{ ok: true; body: any } | { ok: false; message: string }> => {
  try {
    const res = await callBackendResult(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, fetchFn);
    return res.ok ? { ok: true, body: res.body } : { ok: false, message: say(res.status, res.body as { error?: string; message?: string } | null) };
  } catch (e) { return failure(e); }
};

export function ticketQueryString(q: TicketQuery): string {
  const p = new URLSearchParams();
  p.set('tab', q.tab);
  if (q.queue) p.set('queue', q.queue);
  if (q.department) p.set('department', q.department);
  if (q.brand) p.set('brand', q.brand);
  if (q.owner) p.set('owner', q.owner);
  if (q.q.trim()) p.set('q', q.q.trim());
  p.set('ps', String(q.ps));
  p.set('page', String(q.page));
  return p.toString();
}

export const loadTickets = (q: TicketQuery, fetchFn: typeof fetch = fetch) => get<TicketList>(`/api/support-tickets?${ticketQueryString(q)}`, (b) => Array.isArray(b.rows), fetchFn);
export const loadTicket = (id: string, fetchFn: typeof fetch = fetch) => get<TicketDetail>(`/api/support-tickets/${encodeURIComponent(id)}`, (b) => Boolean(b.ticket), fetchFn);
export const loadSupportSettings = (fetchFn: typeof fetch = fetch) => get<SupportSettings>('/api/support-settings', (b) => Array.isArray(b.mailboxes), fetchFn);
export const loadOrderTickets = (orderNumber: string, fetchFn: typeof fetch = fetch) => get<{ tickets: OrderTicket[] }>(`/api/orders/${orderNumber}/tickets`, (b) => Array.isArray(b.tickets), fetchFn);

export type TicketChange =
  | { action: 'status'; status: Status } | { action: 'department'; department: string } | { action: 'owner'; staffId: string } | { action: 'take' }
  | { action: 'note'; text: string } | { action: 'link'; orderName: string } | { action: 'unlink'; orderId: string } | { action: 'merge'; into: string } | { action: 'priority'; priority: 'normal' | 'high' } | { action: 'notTicket' };
export const changeTicket = (id: string, change: TicketChange, fetchFn: typeof fetch = fetch) => post(`/api/support-tickets/${encodeURIComponent(id)}`, change, fetchFn);
export const createTicket = (t: { mailboxId: string; customerEmail: string; customerName: string; subject: string; bodyText: string; topic?: string; photos?: { resourceUrl: string; filename: string }[] }, fetchFn: typeof fetch = fetch) => post('/api/support-tickets', t, fetchFn);
export const bulkNotTicket = (ids: string[], fetchFn: typeof fetch = fetch) => post('/api/support-tickets', { notTicket: { ids } }, fetchFn);
export const checkMail = (fetchFn: typeof fetch = fetch) => post('/api/support-tickets', { checkMail: true }, fetchFn);
export const bulkAssign = (ids: string[], staffId: string, fetchFn: typeof fetch = fetch) => post('/api/support-tickets', { bulkAssign: { ids, staffId } }, fetchFn);
export const saveReplyTemplates = (list: { id?: string; name: string; text: string }[], fetchFn: typeof fetch = fetch) => post('/api/support-settings', { replyTemplates: list }, fetchFn);

/** Puts the customer's first name, full name and the order number into a ready-made reply: {name}, {fullname}, {order} (also {{name}} and so on). */
export function fillTemplate(text: string, who: { name?: string | null; order?: string | null }): string {
  const full = String(who.name ?? '').trim();
  const first = full.split(/\s+/)[0] || 'there';
  return text.replace(/\{\{?\s*(name|fullname|order)\s*\}?\}/gi, (_m, k: string) => (k.toLowerCase() === 'name' ? first : k.toLowerCase() === 'fullname' ? full || 'there' : who.order ?? ''));
}

export const saveTicketAlert = (alertTo: string, fetchFn: typeof fetch = fetch) => post('/api/support-settings', { alertTo }, fetchFn);
export const addDepartment = (d: { name: string; queue: string }, fetchFn: typeof fetch = fetch) => post('/api/support-settings', { newDepartment: d }, fetchFn);
export const addMailbox = (m: { address: string; name: string; queue: string; defaultDepartment: string }, fetchFn: typeof fetch = fetch) => post('/api/support-settings', { newMailbox: m }, fetchFn);
export const saveDepartment = (d: { id: string; name?: string; keywords: string; staffIds: string[]; active: boolean }, fetchFn: typeof fetch = fetch) => post('/api/support-settings', { department: d }, fetchFn);
export const addRule = (r: { kind: 'sender' | 'subject'; pattern: string; note: string }, fetchFn: typeof fetch = fetch) => post('/api/support-settings', { rule: r }, fetchFn);
export const removeRule = (id: string, fetchFn: typeof fetch = fetch) => post('/api/support-settings', { removeRule: id }, fetchFn);
export const saveSignature = (signature: SignatureDetails, fetchFn: typeof fetch = fetch) => post('/api/support-settings', { signature }, fetchFn);
export const saveMailbox = (m: { id: string; name: string; teamName?: string; defaultDepartment: string; active: boolean }, fetchFn: typeof fetch = fetch) => post('/api/support-settings', { mailbox: m }, fetchFn);

const two = (n: number) => String(n).padStart(2, '0');
/** "18/12/2026 14:05" in the browser's time. */
export function when(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** "12 min", "3 h", "2 days": how long ago. */
export function ago(iso: string | null, now: number = Date.now()): string {
  if (!iso) return '';
  const mins = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins} min`;
  if (mins < 60 * 48) return `${Math.round(mins / 60)} h`;
  return `${Math.round(mins / 1440)} days`;
}

/** A ticket waiting for a reply for more than a day shows red. */
export const isLate = (row: Pick<TicketRow, 'waiting' | 'lastCustomerAt'>, now: number = Date.now()): boolean =>
  row.waiting && Boolean(row.lastCustomerAt) && now - new Date(row.lastCustomerAt as string).getTime() > 24 * 3600 * 1000;

export interface ReportFigures { created: number; toDo: number; resolved: number; avgFirstActionHours: number | null; avgFirstReplyHours: number | null; avgResolutionHours: number | null }
export interface SupportReport {
  summary: ReportFigures; byDepartment: ({ name: string } & ReportFigures)[]; byPerson: ({ name: string } & ReportFigures)[]; byDay: { day: string; created: number }[];
  from: string; to: string; queue: string; capped: boolean; toDoNow: number;
}
export const loadSupportReport = (q: { from: string; to: string; queue: string }, fetchFn: typeof fetch = fetch) => {
  const p = new URLSearchParams();
  if (q.from) p.set('from', q.from);
  if (q.to) p.set('to', q.to);
  if (q.queue) p.set('queue', q.queue);
  return get<SupportReport>(`/api/support-report?${p.toString()}`, (b) => Boolean(b.summary), fetchFn);
};

const cell = (v: string) => (/^[=+@\-\t\r]/.test(v) ? `'${v}` : v);
const quote = (v: string | number) => `"${cell(String(v)).replace(/"/g, '""')}"`;
const num = (h: number | null) => (h === null ? '' : String(Math.round(h * 10) / 10));

/** The report as a CSV: one block for departments and one for people, hours as numbers. */
export function reportCsv(r: SupportReport): string {
  const head = ['Name', 'Tickets', 'Still to do', 'Resolved or closed', 'Avg hours to first action', 'Avg hours to first reply', 'Avg hours to resolve'];
  const line = (g: { name: string } & ReportFigures) => [g.name, g.created, g.toDo, g.resolved, num(g.avgFirstActionHours), num(g.avgFirstReplyHours), num(g.avgResolutionHours)].map(quote).join(',');
  return [
    `Support report,${quote(r.from)},${quote(r.to)}`, '', 'By department', head.map(quote).join(','), ...r.byDepartment.map(line),
    '', 'By person', head.map(quote).join(','), ...r.byPerson.map(line), '', 'By day', 'Day,Tickets', ...r.byDay.map((d) => `${quote(d.day)},${d.created}`),
  ].join('\r\n');
}

export interface SupplierDraft { ticket: { id: string; number: number; subject: string }; brands: { brand: string; email: string; cc: string; subject: string; bodyText: string }[] }
export const loadSupplierDraft = (id: string, fetchFn: typeof fetch = fetch) => get<SupplierDraft>(`/api/support-tickets/${encodeURIComponent(id)}?supplier=1`, (b) => Array.isArray(b.brands), fetchFn);
export const sendTicketReply = (id: string, text: string, fetchFn: typeof fetch = fetch) => post(`/api/support-tickets/${encodeURIComponent(id)}`, { reply: { text } }, fetchFn);
export const createSupplierTicket = (id: string, s: { brand: string; to: string; cc: string; subject: string; bodyText: string; photos?: { resourceUrl: string; filename: string }[] }, fetchFn: typeof fetch = fetch) => post(`/api/support-tickets/${encodeURIComponent(id)}`, { supplierTicket: s }, fetchFn).then((r) => (!r.ok && r.message === EXPLAIN.bad_email ? { ok: false as const, message: 'Enter a valid supplier email address.' } : r));

export const gmailConnectUrl = (mailboxId: string, fetchFn: typeof fetch = fetch) => get<{ url: string }>(`/api/gmail/connect?mailbox=${encodeURIComponent(mailboxId)}`, (b) => typeof b.url === 'string', fetchFn);
export const gmailDisconnect = (id: string, fetchFn: typeof fetch = fetch) => post('/api/support-settings', { gmailDisconnect: id }, fetchFn);
export const gmailCheck = (id: string, fetchFn: typeof fetch = fetch) => post('/api/support-settings', { gmailCheck: id }, fetchFn);

/** What a ticket logged by hand is about. Photos are needed for the first three. */
export const TOPICS = [
  { value: 'damage', label: 'Damaged or faulty item', photos: true }, { value: 'replacement', label: 'Replacement', photos: true }, { value: 'missing', label: 'Missing or wrong item', photos: true },
  { value: 'delivery', label: 'Delivery', photos: false }, { value: 'payment', label: 'Payment or refund', photos: false }, { value: 'other', label: 'Other enquiry', photos: false },
];
