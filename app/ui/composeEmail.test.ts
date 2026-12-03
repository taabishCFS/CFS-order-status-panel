import { describe, expect, it } from 'vitest';
import { composerTemplates, loadDraft, sendDraft } from './composeEmail';

const ok = (body: unknown, status = 200) => (async () => Response.json(body, { status })) as unknown as typeof fetch;

describe('composeEmail', () => {
  it('hides the layout and supplier templates', () => {
    expect(composerTemplates([{ key: 'layout', name: 'L' }, { key: 'supplier.chaseup', name: 'S' }, { key: 'tracking', name: 'T' }])).toEqual([{ key: 'tracking', name: 'T' }]);
  });
  it('loads a draft and explains a failure', async () => {
    expect(await loadDraft('1', 'tracking', ok({ to: 'a@b', subject: 'S', html: '<p>x</p>' }))).toEqual({ ok: true, data: { to: 'a@b', subject: 'S', html: '<p>x</p>' } });
    expect(await loadDraft('1', 'x', ok({ error: 'unknown_template' }, 422))).toEqual({ ok: false, message: 'That template was not found.' });
  });
  it('sends and explains a refusal', async () => {
    expect(await sendDraft('1', 'S', '<p>x</p>', 'k', ok({ ok: true, rows: [{ id: '1', kind: 'customer', recipient: 'a@b', status: 'queued', error: null }] }))).toMatchObject({ ok: true });
    expect(await sendDraft('1', 'S', '<p>x</p>', 'k', ok({ error: 'no_permission', message: 'Not allowed.' }, 403))).toEqual({ ok: false, message: 'You do not have permission to email customers.' });
  });
});
