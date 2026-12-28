import { useState } from 'react';
import { siteBadge } from './brandRow';
import { logoFor, markFor } from './siteLogos';

// A site's mark in a list: its uploaded logo, or the text mark when it has none (or the picture does not load).
export default function SiteMark({ code, logos, left }) {
  const [broken, setBroken] = useState(null);
  const url = logoFor(logos, code);
  if (url && broken !== url) return <img src={url} alt={code ?? 'CFS'} onError={() => setBroken(url)} style={{ display: 'block', maxWidth: 90, maxHeight: 28, objectFit: 'contain', margin: left ? 0 : '0 auto' }} />;
  const m = markFor(logos, code);
  const b = siteBadge(m.code, m.name, m.isDefault);
  return <span style={b.style}>{b.text}</span>;
}
