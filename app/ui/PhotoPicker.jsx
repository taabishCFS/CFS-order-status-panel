import { useState } from 'react';
import { MAX_PHOTOS, photoProblem } from './ticketPhotos';

// Photo input for a ticket or replacement order. `files` is the list the form keeps; `required` shows the star and the reminder.
export default function PhotoPicker({ files, onChange, required, label = 'Photos' }) {
  const [key, setKey] = useState(0);
  const [problem, setProblem] = useState(null);

  function add(e) {
    const picked = Array.from(e.currentTarget.files ?? []);
    if (!picked.length) return;
    const next = [...files, ...picked];
    const bad = photoProblem(next);
    setProblem(bad);
    if (!bad) onChange(next);
    setKey((k) => k + 1); // empties the drop zone so the same file can be picked again
  }

  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <s-drop-zone key={key} label={`${label}${required ? ' *' : ''}`} accept="image/*" multiple onChange={add} />
      {required && files.length === 0 && <s-text color="subdued">At least one photo is needed before this can be saved.</s-text>}
      {problem && <s-banner tone="critical">{problem}</s-banner>}
      {files.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {files.map((f, i) => (
            <span key={`${f.name}-${i}`} style={{ display: 'inline-flex', gap: 6, alignItems: 'center', border: '1px solid #c9ced6', borderRadius: 999, padding: '3px 10px', fontSize: 13 }}>
              {f.name}
              <button type="button" aria-label={`Remove ${f.name}`} onClick={() => onChange(files.filter((_, j) => j !== i))} style={{ border: 0, background: 'none', cursor: 'pointer', fontSize: 15, lineHeight: 1 }}>×</button>
            </span>
          ))}
          {files.length < MAX_PHOTOS && <span style={{ color: '#52606d', fontSize: 12, alignSelf: 'center' }}>{files.length} of {MAX_PHOTOS}</span>}
        </div>
      )}
    </div>
  );
}
