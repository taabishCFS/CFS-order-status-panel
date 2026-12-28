// The logo of each site (uploaded on Settings > Site details), shown in the lists in place of the text mark.
import { useEffect, useState } from 'react';
import { loadBrandEmails } from './brandEmails';

// The logo every site starts with (the old app used it for all of them). Only the default site keeps showing it; any other site shows
// its text mark (its name) until its own logo is uploaded.
export const DEFAULT_LOGO = 'https://www.choicefurnituresuperstore.co.uk/img/brand/Choice-Obsedian.png';
const TTL_MS = 60 * 1000;

export type SiteLogos = Map<string, string>;

/** code (lower case) -> logo address, leaving out a site that only has the starting logo and is not a Choice site. */
export function logoMap(sites: { code: string; name?: string; logoUrl: string; isDefault?: boolean }[]): SiteLogos {
  const map: SiteLogos = new Map(sites.filter((s) => s.logoUrl && (s.logoUrl !== DEFAULT_LOGO || s.isDefault)).map((s) => [s.code.toLowerCase(), s.logoUrl]));
  const chosen = sites.find((s) => s.isDefault && s.logoUrl);
  if (chosen) map.set(DEFAULT_KEY, chosen.logoUrl); // an order with no site shows the default site's logo
  for (const s of sites) if (s.name) map.set(NAME_PREFIX + s.code.toLowerCase(), s.name); // the text mark of a site with no logo
  const home = sites.find((s) => s.isDefault);
  if (home) { map.set(DEFAULT_CODE_KEY, home.code.toLowerCase()); if (home.name) map.set(DEFAULT_NAME_KEY, home.name); }
  return map;
}
const DEFAULT_KEY = '__default';
const DEFAULT_CODE_KEY = '__defaultCode';
const DEFAULT_NAME_KEY = '__defaultName';
const NAME_PREFIX = 'name:';

/** The logo to show for an order's site, or null (show the text mark). An order with no site is a Choice order. */
export function logoFor(logos: SiteLogos, code: string | null | undefined): string | null {
  if (!code) return logos.get(DEFAULT_KEY) ?? null;
  return logos.get(code.toLowerCase()) ?? null;
}

/** What to write in the text mark of an order's site: its name, whether it is the default site, and the code. An order with no site is the default site's. */
export function markFor(logos: SiteLogos, code: string | null | undefined): { code: string | null; name: string | null; isDefault: boolean } {
  const home = logos.get(DEFAULT_CODE_KEY) ?? null;
  const key = code ? code.toLowerCase() : home;
  const isDefault = !code || key === home;
  return { code: code ?? home, name: (key ? logos.get(NAME_PREFIX + key) : null) ?? (isDefault ? logos.get(DEFAULT_NAME_KEY) ?? null : null), isDefault };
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
