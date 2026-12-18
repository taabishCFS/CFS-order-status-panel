// The logo of each site (uploaded on Settings > Site details), shown in the lists in place of the text mark.
import { useEffect, useState } from 'react';
import { loadBrandEmails } from './brandEmails';

// The logo every site starts with (the old app used it for all of them). Only the Choice sites keep showing it; any other site shows
// its text mark until its own logo is uploaded.
export const DEFAULT_LOGO = 'https://www.choicefurnituresuperstore.co.uk/img/brand/Choice-Obsedian.png';
const isChoice = (code: string | null | undefined) => !code || /^(cfs|choice)/i.test(code);
const TTL_MS = 60 * 1000;

export type SiteLogos = Map<string, string>;

/** code (lower case) -> logo address, leaving out a site that only has the starting logo and is not a Choice site. */
export function logoMap(sites: { code: string; logoUrl: string }[]): SiteLogos {
  return new Map(sites.filter((s) => s.logoUrl && (s.logoUrl !== DEFAULT_LOGO || isChoice(s.code))).map((s) => [s.code.toLowerCase(), s.logoUrl]));
}

/** The logo to show for an order's site, or null (show the text mark). An order with no site is a Choice order. */
export function logoFor(logos: SiteLogos, code: string | null | undefined): string | null {
  return logos.get((code ?? 'cfs').toLowerCase()) ?? (isChoice(code) ? logos.get('cfs') ?? null : null);
}

let cached: { at: number; map: SiteLogos } | null = null;
let pending: Promise<SiteLogos> | null = null;

async function fetchLogos(fetchFn: typeof fetch): Promise<SiteLogos> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.map;
  pending ??= loadBrandEmails(fetchFn)
    .then((r) => { const map = r.ok ? logoMap(r.sites) : new Map<string, string>(); cached = { at: Date.now(), map }; return map; })
    .finally(() => { pending = null; });
  return pending;
}

/** Forget what was loaded (after a logo is uploaded). */
export const forgetLogos = () => { cached = null; };

/** The site logos, empty until loaded (or if they cannot be loaded). */
export function useSiteLogos(fetchFn: typeof fetch = fetch): SiteLogos {
  const [logos, setLogos] = useState<SiteLogos>(cached?.map ?? new Map());
  useEffect(() => {
    let live = true;
    fetchLogos(fetchFn).then((m) => { if (live) setLogos(m); });
    return () => { live = false; };
  }, [fetchFn]);
  return logos;
}
