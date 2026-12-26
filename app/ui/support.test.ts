import { describe, expect, it } from 'vitest';
import { ago, createTicket, fillTemplate, isLate, loadTickets, reportCsv, ticketQueryString } from './support';

const reply = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('support client', () => {
  it('builds the list address from the filters', () => {
    expect(ticketQueryString({ tab: 'mine', queue: 'sales', department: 'Sales', owner: '', q: ' sam ', page: 2, ps: 20 })).toBe('tab=mine&queue=sales&department=Sales&q=sam&ps=20&page=2');
  });
  it('says what went wrong in plain words', async () => {
    const res = await createTicket({ mailboxId: 'm', customerEmail: 'x', customerName: '', subject: 's', bodyText: 'b' }, reply(400, { error: 'bad_email' }) as unknown as typeof fetch);
    expect(res).toEqual({ ok: false, message: 'Enter the customer\'s email address.' });
    expect(await loadTickets({ tab: 'all', queue: '', department: '', owner: '', q: '', page: 1, ps: 20 }, reply(500, {}) as unknown as typeof fetch)).toEqual({ ok: false, message: 'The server answered with status 500.' });
  });
  it('writes ages and flags tickets waiting over a day', () => {
    const now = new Date('2026-12-18T12:00:00Z').getTime();
    expect(ago('2026-12-18T11:30:00Z', now)).toBe('30 min');
    expect(ago('2026-12-18T06:00:00Z', now)).toBe('6 h');
    expect(ago('2026-12-14T12:00:00Z', now)).toBe('4 days');
    expect(isLate({ waiting: true, lastCustomerAt: '2026-12-17T10:00:00Z' }, now)).toBe(true);
    expect(isLate({ waiting: true, lastCustomerAt: '2026-12-18T10:00:00Z' }, now)).toBe(false);
    expect(isLate({ waiting: false, lastCustomerAt: '2026-12-10T10:00:00Z' }, now)).toBe(false);
  });

  it('writes the report as a CSV, hours as numbers, and defuses a name that starts like a formula', () => {
    const f = { created: 2, toDo: 1, resolved: 1, avgFirstActionHours: 1.54, avgFirstReplyHours: null, avgResolutionHours: 10 };
    const csv = reportCsv({ summary: f, byDepartment: [{ name: '=Evil', ...f }], byPerson: [{ name: 'Ann', ...f }], byDay: [{ day: '2026-12-10', created: 2 }], from: '2026-12-01', to: '2026-12-31', queue: '', capped: false, toDoNow: 1 });
    expect(csv).toContain('"\'=Evil","2","1","1","1.5","","10"');
    expect(csv).toContain('"Ann","2","1","1","1.5","","10"');
    expect(csv).toContain('"2026-12-10",2');
  });
});

describe('fillTemplate', () => {
  it('puts the first name, full name and order number into a ready-made reply', () => {
    expect(fillTemplate('Hi {name}, order {order}. Dear {{fullname}}.', { name: 'Sam Patel', order: '#1052' })).toBe('Hi Sam, order #1052. Dear Sam Patel.');
    expect(fillTemplate('Hi {name}', { name: '', order: null })).toBe('Hi there');
  });
});
