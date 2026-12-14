// The coloured site and status labels on Orders by Brand, as the old page draws them.
const BOX = { display: 'inline-block', padding: '3px 10px', borderRadius: 4, fontWeight: 700, fontSize: 12, whiteSpace: 'nowrap' } as const;

/** Choice shows as its white wordmark box, every other site as a dark red tag. */
export function siteBadge(code: string | null) {
  // An order with no site code is a Choice order, as the emails treat it.
  return !code || /^(cfs|choice)/i.test(code)
    ? { text: 'CHOICE', style: { ...BOX, background: '#fff', border: '1px solid #dde3ea', fontFamily: 'Georgia, serif', fontSize: 14 } }
    : { text: code.toUpperCase(), style: { ...BOX, background: '#8b1e16', color: '#fff' } };
}

const COLOURS: [RegExp, string][] = [
  [/cancel|deleted|service issue/i, '#c4123f'],
  [/container stock|coming/i, '#1fbf92'],
  [/allocated|in stock|completed|paid/i, '#27ae60'],
  [/payment|hold|delay/i, '#c25e00'],
];
export const statusColour = (label: string): string => COLOURS.find(([test]) => test.test(label))?.[1] ?? '#52606d';
