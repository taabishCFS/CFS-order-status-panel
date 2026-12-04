import { describe, expect, it } from 'vitest';
import { loadReview, saveReview } from './orderReview';

const ok = (body: unknown, status = 200) => (async () => Response.json(body, { status })) as unknown as typeof fetch;
const review = { eligible: true, requestSent: true, sentAt: null, updatedByName: 'Sam' };

describe('orderReview', () => {
  it('loads the flag', async () => {
    expect(await loadReview('1', ok({ review }))).toEqual({ ok: true, data: review });
  });
  it('saves and returns the note', async () => {
    expect(await saveReview('1', true, ok({ ok: true, review, note: 'x' }))).toEqual({ ok: true, data: { review, note: 'x' } });
  });
  it('explains refusals', async () => {
    expect(await saveReview('1', true, ok({ error: 'email_off' }, 409))).toEqual({ ok: false, message: 'Customer email is switched off on the backend, so the review request was not sent.' });
    expect(await saveReview('1', true, ok({ error: 'no_permission' }, 403))).toMatchObject({ ok: false });
  });
});
