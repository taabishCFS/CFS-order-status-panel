// Uploads a site's logo from Settings: to Shopify Files through the server, and the new link comes back.
import { callBackendResult } from './backend';

type Body = { target?: { url: string; resourceUrl: string; parameters: { name: string; value: string }[] }; url?: string; error?: string; message?: string } | null;
const post = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const say = (status: number, b: Body) => b?.message ?? (b?.error === 'staff_not_verified' ? 'Only a verified staff member can change settings.' : `The server answered with status ${status}.`);

export const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
export const LOGO_MAX_BYTES = 2 * 1024 * 1024;

/** The problem with the chosen file, or null. */
export function logoProblem(file: { type: string; size: number }): string | null {
  if (!LOGO_TYPES.includes(file.type)) return 'The logo must be a PNG, JPG, WEBP or GIF image.';
  if (file.size > LOGO_MAX_BYTES) return 'The logo must be smaller than 2 MB.';
  return null;
}

export async function uploadSiteLogo(code: string, file: File, fetchFn: typeof fetch = fetch): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  const problem = logoProblem(file);
  if (problem) return { ok: false, message: problem };
  try {
    const staged = await callBackendResult('/api/site-logo', post({ stage: { filename: file.name, mimeType: file.type, size: file.size } }), fetchFn);
    const target = (staged.body as Body)?.target;
    if (!staged.ok || !target) return { ok: false, message: say(staged.status, staged.body as Body) };
    const form = new FormData();
    for (const p of target.parameters) form.append(p.name, p.value);
    form.append('file', file);
    const up = await fetchFn(target.url, { method: 'POST', body: form });
    if (!up.ok) return { ok: false, message: `The file could not be uploaded (status ${up.status}). Try again.` };
    const saved = await callBackendResult('/api/site-logo', post({ code, resourceUrl: target.resourceUrl, filename: file.name }), fetchFn);
    const b = saved.body as Body;
    return saved.ok && typeof b?.url === 'string' ? { ok: true, url: b.url } : { ok: false, message: say(saved.status, b) };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}
