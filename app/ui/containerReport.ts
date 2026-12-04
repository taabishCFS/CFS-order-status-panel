// The Container by Vendor spreadsheet: staff pick a period and get a short-lived download link.
import { callBackendResult } from './backend';

export const PERIODS = [
  { value: 'this_week', label: 'This Week' }, { value: 'this_month', label: 'This Month' },
  { value: 'last_month', label: 'Last Month' }, { value: 'last_2_months', label: 'Last 2 Months' },
  { value: 'last_6_months', label: 'Last 6 Months' }, { value: 'this_year', label: 'This Year' },
  { value: 'last_year', label: 'Last Year' }, { value: 'custom', label: 'Custom Range' },
];

export type LinkResult = { ok: true; url: string; filename: string } | { ok: false; message: string };

export async function containerVendorLink(preset: string, start: string, end: string, fetchFn: typeof fetch = fetch): Promise<LinkResult> {
  const query = new URLSearchParams({ preset, start, end });
  try {
    const res = await callBackendResult(`/api/container-vendor-report?${query}`, undefined, fetchFn);
    const body = res.body as { url?: string; filename?: string; message?: string } | null;
    if (res.ok && body?.url) return { ok: true, url: body.url, filename: body.filename ?? 'Container_By_Vendor.xlsx' };
    return { ok: false, message: body?.message ?? `The server answered with status ${res.status}.` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}
