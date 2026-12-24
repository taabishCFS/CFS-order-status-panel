// Photos on tickets and replacement orders: each photo goes straight from the browser to Shopify's staging address, then the form sends the
// returned links with the ticket. The server refuses to save the ticket without them where photos are required.
import { callBackendResult } from './backend';

export interface UploadedPhoto { resourceUrl: string; filename: string }
export const MAX_PHOTOS = 8;
export const MAX_PHOTO_BYTES = 20 * 1024 * 1024;
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/heic'];

type Staged = { target?: { url: string; resourceUrl: string; parameters: { name: string; value: string }[] }; error?: string; message?: string };

/** Problems with the chosen files, or null when they are fine. */
export function photoProblem(files: File[]): string | null {
  if (files.length > MAX_PHOTOS) return `Add at most ${MAX_PHOTOS} photos.`;
  const bad = files.find((f) => !PHOTO_TYPES.includes(f.type));
  if (bad) return `${bad.name} is not a photo (use JPG, PNG, GIF, WEBP or HEIC).`;
  const big = files.find((f) => f.size > MAX_PHOTO_BYTES);
  if (big) return `${big.name} is too big. Pick photos under 20 MB.`;
  return null;
}

/** Uploads every file. `path` is the API route that answers { stage } with where to upload. */
export async function uploadPhotos(files: File[], path: string, fetchFn: typeof fetch = fetch): Promise<{ ok: true; photos: UploadedPhoto[] } | { ok: false; message: string }> {
  const photos: UploadedPhoto[] = [];
  try {
    for (const file of files) {
      const res = await callBackendResult(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ stage: { filename: file.name, mimeType: file.type, size: file.size } }) }, fetchFn);
      const b = res.body as Staged | null;
      if (!res.ok || !b?.target) return { ok: false, message: (b?.error === 'shopify' && b.message ? `Shopify said: ${b.message}` : '') || (b?.error === 'staff_not_verified' ? 'Only a verified staff member can add photos.' : '') || b?.message || `The photo could not be prepared (status ${res.status}).` };
      const form = new FormData();
      for (const p of b.target.parameters) form.append(p.name, p.value);
      form.append('file', file);
      const up = await fetchFn(b.target.url, { method: 'POST', body: form });
      if (!up.ok) return { ok: false, message: `${file.name} could not be uploaded (status ${up.status}). Try again.` };
      photos.push({ resourceUrl: b.target.resourceUrl, filename: file.name });
    }
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
  return { ok: true, photos };
}
