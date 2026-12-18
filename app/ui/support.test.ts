import { describe, expect, it } from 'vitest';
import { ago, createTicket, isLate, loadTickets, ticketQueryString } from './support';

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
});
