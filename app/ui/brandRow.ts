// The coloured site and status labels on Orders by Brand, as the old page draws them.
const BOX = { display: 'inline-block', padding: '3px 10px', borderRadius: 4, fontWeight: 700, fontSize: 12, whiteSpace: 'nowrap' } as const;

/**
 * The site's mark in a list, drawn as text when the site has no logo yet (the old list showed the logo images). The text is the site's name
 * from Settings > Site details, so a new site shows its own name; the default site gets the plain white box, every other site a dark red tag.
 */
export function siteBadge(code: string | null, name?: string | null, isDefault = false) {
  const text = (name || code || '').toUpperCase();
  if (isDefault) return { text, style: { ...BOX, background: '#fff', border: '1px solid #dde3ea', fontFamily: 'Georgia, serif', fontSize: 14 } };
  return { text, style: { ...BOX, background: '#8b1e16', color: '#fff' } };
}

const COLOURS: [RegExp, string][] = [
  [/cancel|deleted|service issue/i, '#c4123f'],
  [/container stock|coming/i, '#1fbf92'],
  [/allocated|in stock|completed|paid/i, '#27ae60'],
  [/payment|hold|delay/i, '#c25e00'],
];
export const statusColour = (label: string): string => COLOURS.find(([test]) => test.test(label))?.[1] ?? '#52606d';
