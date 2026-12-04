import { describe, expect, it } from 'vitest';
import { doneText, fileProblem, loadProformas, uploadProforma } from './proforma';

const f = (name: string, size = 100, type = 'application/pdf') => new File([new Uint8Array(size)], name, { type });

describe('proforma client', () => {
  it('checks the file first', () => {
    expect(fileProblem(f('a.pdf'))).toBeNull();
    expect(fileProblem(f('a.exe', 5, 'application/x-msdownload'))).toMatch(/not a supported type/);
    expect(fileProblem(f('big.pdf', 21 * 1024 * 1024))).toMatch(/20 MB/);
  });
  it('stages, uploads, then links to the ticked lines', async () => {
    const calls: string[] = [];
    let linked: unknown;
    const fetchFn = (async (url: string, init?: RequestInit) => {
      calls.push(url);
      if (url === 'https://upload.example/') return new Response(null, { status: 201 });
      const body = JSON.parse(String(init?.body));
      if (body.stage) return Response.json({ ok: true, target: { url: 'https://upload.example/', resourceUrl: 'https://x.googleapis.com/f', parameters: [] } });
      linked = body.add;
      return Response.json({ ok: true, linkedLines: 2, linkedOrders: 0, skipped: 0 });
    }) as unknown as typeof fetch;
    const r = await uploadProforma(f('p.pdf'), { lineIds: ['gid://shopify/LineItem/1', 'gid://shopify/LineItem/2'] }, fetchFn);
    expect(r).toEqual({ ok: true, data: { linkedLines: 2, linkedOrders: 0, skipped: 0 } });
    expect(calls).toEqual(['/api/proforma', 'https://upload.example/', '/api/proforma']);
    expect(linked).toMatchObject({ lineIds: ['gid://shopify/LineItem/1', 'gid://shopify/LineItem/2'], orderIds: [] });
  });
  it('explains a refusal and a bad file without calling the server', async () => {
    const refused = (async () => Response.json({ error: 'no_permission' }, { status: 403 })) as unknown as typeof fetch;
    expect(await uploadProforma(f('p.pdf'), { lineIds: [] }, refused)).toEqual({ ok: false, message: 'You do not have permission to work with supplier invoices.' });
    const never = (async () => { throw new Error('no call'); }) as unknown as typeof fetch;
    expect(await uploadProforma(f('a.exe', 5, 'application/x-msdownload'), { lineIds: [] }, never)).toMatchObject({ ok: false });
  });
  it('words the result and loads the list', async () => {
    expect(doneText({ linkedLines: 3, linkedOrders: 0, skipped: 1 }, 'p.pdf')).toBe('p.pdf linked to 3 lines. 1 not found in the app and skipped.');
    expect(doneText({ linkedLines: 0, linkedOrders: 1, skipped: 0 }, 'p.pdf')).toBe('p.pdf linked to 1 order.');
    const ok = (async () => Response.json({ proformas: [{ id: 1, filename: 'p.pdf', size: 1, url: null, uploadedByName: 'Sam', createdAt: 'x', links: [] }] })) as unknown as typeof fetch;
    expect(await loadProformas('1', ok)).toMatchObject({ ok: true });
  });
});
