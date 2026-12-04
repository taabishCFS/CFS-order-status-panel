import { describe, expect, it } from 'vitest';
import { buildLog, loadActivity } from './activity';

const entry = (id: string, at: string, over = {}) => ({ id, at, by: { name: 'Sam', source: 'session-token' }, scope: 'note', changes: [], note: 'Called customer', ...over }) as never;

describe('activity log', () => {
  it('merges history and server events newest first', () => {
    const rows = buildLog([entry('1', '2026-12-01T10:00:00Z'), entry('2', '2026-12-03T10:00:00Z', { by: { name: 'Ann', source: 'self-declared' } })], [{ id: 'email-1', at: '2026-12-02T10:00:00Z', by: 'Sam', type: 'Email', text: 'Email sent' }], () => 'x');
    expect(rows.map((r) => r.id)).toEqual(['h-2', 'email-1', 'h-1']);
    expect(rows[0].by).toBe('Ann (unverified)');
    expect(rows[2]).toMatchObject({ type: 'Note', lines: ['Called customer'] });
  });
  it('loads events, or null when the server fails', async () => {
    const ok = (async () => Response.json({ events: [{ id: 'a', at: 'x', by: 'b', type: 't', text: 'u' }] })) as unknown as typeof fetch;
    expect(await loadActivity('1', ok)).toHaveLength(1);
    expect(await loadActivity('1', (async () => Response.json({}, { status: 500 })) as unknown as typeof fetch)).toBeNull();
  });
});
