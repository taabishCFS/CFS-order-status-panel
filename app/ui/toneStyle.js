// The Polaris `tone` prop does not colour text or links in this app's pages, so red and blue are set directly.
// Red = a balance is owed (partially paid), blue = a replacement order, like the old order lists.
export const RED = { color: '#d72c0d' };
const COLORS = { critical: '#d72c0d', info: '#1a5fd0' };
export const toneStyle = (tone) => (COLORS[tone] ? { color: COLORS[tone] } : undefined);
