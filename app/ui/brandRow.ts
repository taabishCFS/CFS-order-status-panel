// The coloured site and status labels on Orders by Brand, as the old page draws them.
const BOX = { display: 'inline-block', padding: '3px 10px', borderRadius: 4, fontWeight: 700, fontSize: 12, whiteSpace: 'nowrap' } as const;

/**
 * The site's mark in a list, drawn as text in the style of each site's logo (the old list showed the logo images): Choice and Urban Deco
 * as white wordmark boxes, The Furnshop as a dark box, every other site as a dark red tag.
 */
export function siteBadge(code: string | null) {
  // An order with no site code is a Choice order, as the emails treat it.
  if (!code || /^(cfs|choice)/i.test(code)) return { text: 'CHOICE', style: { ...BOX, background: '#fff', border: '1px solid #dde3ea', fontFamily: 'Georgia, serif', fontSize: 14 } };
  if (/^(ud|urban)/i.test(code)) return { text: 'UDUK', style: { ...BOX, background: '#fff', border: '1px solid #dde3ea', letterSpacing: 2, fontSize: 14 } };
  if (/^(tfs|furnshop)/i.test(code)) return { text: 'THE FURNSHOP', style: { ...BOX, background: '#1b2a41', color: '#fff', fontSize: 11 } };
  return { text: code.toUpperCase(), style: { ...BOX, background: '#8b1e16', color: '#fff' } };
}

const COLOURS: [RegExp, string][] = [
  [/cancel|deleted|service issue/i, '#c4123f'],
  [/container stock|coming/i, '#1fbf92'],
  [/allocated|in stock|completed|paid/i, '#27ae60'],
  [/payment|hold|delay/i, '#c25e00'],
];
export const statusColour = (label: string): string => COLOURS.find(([test]) => test.test(label))?.[1] ?? '#52606d';
