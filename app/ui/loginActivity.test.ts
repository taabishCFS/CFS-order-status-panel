import { describe, expect, it } from 'vitest';
import { loginQueryString, loginsCsv, visitLength } from './loginActivity';

describe('login activity page helpers', () => {
  it('builds the query without empty filters', () => {
    expect(loginQueryString({ user: '', keyword: ' ', from: '', to: '', page: 2, ps: 50 })).toBe('ps=50&page=2');
    expect(loginQueryString({ user: 'u1', keyword: 'sam', from: '2026-12-01', to: '', page: 1, ps: 20, all: true })).toBe('user=u1&keyword=sam&from=2026-12-01&ps=20&all=1');
  });
  it('words the length of a visit', () => {
    expect(visitLength('2026-12-18T10:00:00Z', '2026-12-18T10:00:20Z')).toBe('Under a minute');
    expect(visitLength('2026-12-18T10:00:00Z', '2026-12-18T10:12:00Z')).toBe('12 min');
    expect(visitLength('2026-12-18T10:00:00Z', '2026-12-18T11:05:00Z')).toBe('1 h 5 min');
  });
  it('makes a CSV that cannot run as a formula', () => {
    const csv = loginsCsv([{ id: '1', staffId: 'u', name: '=cmd', store: 'ud', ip: '1.1.1.1', device: '', loggedInAt: '2026-12-18T10:00:00Z', lastSeenAt: '2026-12-18T10:10:00Z' }]);
    expect(csv.split('\r\n')[0]).toContain('"User"');
    expect(csv.split('\r\n')[1].startsWith("\"'=cmd\"")).toBe(true);
  });
});
