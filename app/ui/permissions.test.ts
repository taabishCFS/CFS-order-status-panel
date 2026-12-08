import { describe, expect, it } from 'vitest';
import { allowedText, findStaff, loadPermissions, savePermissions, toggleKey } from './permissions';

const reply = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })) as typeof fetch;

describe('permissions', () => {
  it('sums up a collapsed row', () => {
    const defs = [{ key: 'a', label: 'A', detail: '' }, { key: 'b', label: 'B', detail: '' }, { key: 'c', label: 'C', detail: '' }];
    expect(allowedText([], defs)).toBe('No restricted actions');
    expect(allowedText(['a', 'old_key'], defs)).toBe('1 of 3 allowed');
    expect(allowedText(['a', 'b', 'c'], defs)).toBe('All 3 allowed');
  });

  it('finds staff by part of the name', () => {
    const staff = [{ name: 'Taabish Shaikh' }, { name: 'Junaid Khan' }];
    expect(findStaff(staff, ' khan ').map((s) => s.name)).toEqual(['Junaid Khan']);
    expect(findStaff(staff, '')).toHaveLength(2);
  });

  it('toggles a key on and off', () => {
    expect(toggleKey(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggleKey(['a', 'b'], 'a')).toEqual(['b']);
  });
  it('loads the list', async () => {
    const data = { me: { id: '1', name: 'Sam', restricted: false, keys: [], canManage: true }, permissions: [], staff: [] };
    expect(await loadPermissions(reply(200, data))).toEqual({ ok: true, data });
  });
  it('explains a refusal in words', async () => {
    expect(await loadPermissions(reply(403, { error: 'staff_not_verified' }))).toMatchObject({ ok: false, message: expect.stringContaining('verified staff') });
    expect(await savePermissions('1', [], reply(409, { error: 'last_manager' }))).toMatchObject({ ok: false, message: expect.stringContaining('at least one manager') });
    expect(await savePermissions('1', ['refunds'], reply(200, { ok: true }))).toEqual({ ok: true });
  });
});

describe('super admin summary', () => {
  it('says everything is allowed for a super admin', () => {
    expect(allowedText(['super_admin'], [{ key: 'refunds', label: 'R', detail: 'd' }])).toBe('Super admin: everything');
  });
});
