import { describe, expect, it } from 'vitest';
import { addFiles, addNote, initials, linkParts, sizeText, typeOf } from './orderNotes';

const f = (name: string, size = 100, type = 'application/pdf') => new File([new Uint8Array(size)], name, { type });

describe('choosing files', () => {
  it('guesses the type from the ending when the browser gives none', () => {
    expect(typeOf({ name: 'list.CSV', type: '' })).toBe('text/csv');
    expect(typeOf({ name: 'x.pdf', type: 'application/pdf' })).toBe('application/pdf');
    expect(typeOf({ name: 'x.exe', type: '' })).toBe('');
  });
  it('adds files, skips repeats and says what was refused', () => {
    const first = addFiles([], [f('a.pdf'), f('b.exe', 10, 'application/x-msdownload')]);
    expect(first.files.map((x) => x.name)).toEqual(['a.pdf']);
    expect(first.problem).toMatch(/b\.exe is not a supported type/);
    expect(addFiles(first.files, [f('a.pdf')]).files).toHaveLength(1);
  });
  it('stops at 10 files and at 20 MB', () => {
    const many = addFiles([], Array.from({ length: 12 }, (_, i) => f(`f${i}.pdf`)));
    expect(many.files).toHaveLength(10);
    expect(many.problem).toMatch(/only 10 files/);
    const big = addFiles([f('a.pdf', 15 * 1024 * 1024)], [f('b.pdf', 10 * 1024 * 1024)]);
    expect(big.files).toHaveLength(1);
    expect(big.problem).toMatch(/over 20 MB/);
  });
});

describe('small helpers', () => {
  it('formats sizes, initials and links', () => {
    expect(sizeText(2048)).toBe('2 KB');
    expect(sizeText(3 * 1024 * 1024)).toBe('3.0 MB');
    expect(initials('Taabish Shaikh')).toBe('TS');
    expect(initials('')).toBe('?');
    expect(linkParts('pay https://pay.sumup.com/p/s/X1 now')).toEqual([{ text: 'pay ' }, { text: 'https://pay.sumup.com/p/s/X1', href: 'https://pay.sumup.com/p/s/X1' }, { text: ' now' }]);
  });
});

describe('addNote', () => {
  it('uploads each file to Shopify, then saves the note with them', async () => {
    const seen: string[] = [];
    const fetchFn = (async (url: string, init?: RequestInit) => {
      seen.push(url);
      if (url === 'https://upload.example/') return new Response(null, { status: 201 });
      const body = JSON.parse(String(init?.body));
      if (body.stage) return Response.json({ ok: true, target: { url: 'https://upload.example/', resourceUrl: 'https://x.googleapis.com/f', parameters: [{ name: 'key', value: 'k' }] } });
      return Response.json({ ok: true, note: { id: 1, text: body.add.text, authorName: 'Sam', createdAt: '2026-12-03T08:44:00Z', files: [] }, sent: body.add });
    }) as unknown as typeof fetch;
    const r = await addNote('1038', 'hello', [f('a.pdf')], fetchFn);
    expect(r).toMatchObject({ ok: true, data: { id: 1, text: 'hello' } });
    expect(seen).toEqual(['/api/orders/1038/notes', 'https://upload.example/', '/api/orders/1038/notes']);
  });
  it('stops when a file will not upload, and explains a refusal', async () => {
    const up500 = (async (url: string) => (url.startsWith('https://upload') ? new Response(null, { status: 500 }) : Response.json({ ok: true, target: { url: 'https://upload.example/', resourceUrl: 'r', parameters: [] } }))) as unknown as typeof fetch;
    expect(await addNote('1', '', [f('a.pdf')], up500)).toEqual({ ok: false, message: 'a.pdf could not be uploaded (status 500). Try again.' });
    const refused = (async () => Response.json({ error: 'empty' }, { status: 400 })) as unknown as typeof fetch;
    expect(await addNote('1', '', [], refused)).toEqual({ ok: false, message: 'Write a note or attach a file.' });
  });
});
