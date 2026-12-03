import { useCallback, useEffect, useRef, useState } from 'react';
import { MAX_FILES, NOTE_MAX, addFiles, addNote, initials, linkParts, loadNotes, noteWhen, sizeText } from './orderNotes';

// The legacy Internal Notes box: a text box, a drop area for files (up to 10, 20 MB in all), "Save note & files", and the thread of
// earlier notes, oldest first, each with who wrote it and when. Internal only: nothing here is sent to the customer.
const CSS = `
.cfs-notes { display: flex; flex-direction: column; gap: 14px; }
.cfs-notes textarea { width: 100%; min-height: 90px; box-sizing: border-box; padding: 10px; border: 1px solid #c9ced6; border-radius: 6px; font: inherit; resize: vertical; }
.cfs-drop { border: 2px dashed #b4bfcc; border-radius: 8px; background: #f8fafc; padding: 22px 14px; text-align: center; color: #5b6878; }
.cfs-drop.over { background: #eaf2fb; border-color: #4a7fb5; }
.cfs-drop strong { display: block; color: #243447; font-size: 15px; margin: 6px 0 2px; }
.cfs-drop small { display: block; margin-top: 10px; font-size: 11px; }
.cfs-drop button.browse { margin-top: 10px; background: #fff; border: 1px solid #c9ced6; border-radius: 6px; padding: 7px 14px; font-weight: 600; cursor: pointer; }
.cfs-chosen { display: flex; flex-wrap: wrap; gap: 8px; }
.cfs-chip { display: inline-flex; align-items: center; gap: 8px; background: #eef2f6; border-radius: 14px; padding: 4px 6px 4px 12px; font-size: 12px; }
.cfs-chip button { border: 0; background: #d5dce4; border-radius: 50%; width: 18px; height: 18px; line-height: 1; cursor: pointer; }
.cfs-notes-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.cfs-notes-foot span { font-size: 11px; color: #5b6878; }
.cfs-save { background: #2f4560; color: #fff; border: 1px solid #2a3e56; border-radius: 6px; padding: 10px 16px; font-weight: 700; font-size: 12px; cursor: pointer; }
.cfs-save:disabled { opacity: .45; cursor: not-allowed; }
.cfs-note { border: 1px solid #dfe4ea; border-radius: 10px; padding: 12px 14px; background: #fff; }
.cfs-note:nth-child(even) { background: #eef3f9; }
.cfs-note-head { display: flex; align-items: center; gap: 10px; padding-bottom: 8px; border-bottom: 1px solid #e3e8ee; }
.cfs-avatar { width: 28px; height: 28px; border-radius: 50%; background: #dfe6ee; display: grid; place-items: center; font-size: 11px; font-weight: 700; color: #3a4a5d; }
.cfs-note-head b { flex: 1; }
.cfs-note-head small { color: #5b6878; }
.cfs-note p { margin: 10px 0 0; white-space: pre-wrap; word-break: break-word; }
.cfs-note-files { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.cfs-note-files a { font-size: 12px; background: #eef2f6; border-radius: 12px; padding: 4px 10px; text-decoration: none; color: #1f4f8f; }
`;

export default function InternalNotesSection({ id, verified }) {
  const [notes, setNotes] = useState(null);
  const [error, setError] = useState(null);
  const [text, setText] = useState('');
  const [files, setFiles] = useState([]);
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const input = useRef(null);

  const load = useCallback(async () => {
    const res = await loadNotes(id);
    if (res.ok) { setNotes(res.data); setError(null); } else setError(res.message);
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const take = (list) => { const r = addFiles(files, [...list]); setFiles(r.files); setProblem(r.problem); };
  const canSave = Boolean(verified) && !busy && (text.trim() || files.length > 0) && text.length <= NOTE_MAX;

  async function save() {
    setBusy(true);
    setError(null);
    const res = await addNote(id, text, files);
    setBusy(false);
    if (!res.ok) { setError(res.message); return; }
    setNotes((n) => [...(n ?? []), res.data]);
    setText('');
    setFiles([]);
    setProblem(null);
  }

  return (
    <s-section heading="Internal notes">
      <style>{CSS}</style>
      <div className="cfs-notes">
        {!verified && <s-banner tone="warning">Adding notes needs a verified Shopify staff sign-in.</s-banner>}
        {error && <s-banner tone="critical" dismissible onDismiss={() => setError(null)}>{error}</s-banner>}
        {problem && <s-banner tone="warning" dismissible onDismiss={() => setProblem(null)}>{problem}</s-banner>}
        <textarea aria-label="Internal note" placeholder="Add an internal note (optional when attaching files)" value={text} maxLength={NOTE_MAX} onChange={(e) => setText(e.target.value)} />
        <div
          className={`cfs-drop${over ? ' over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files); }}
        >
          <span aria-hidden="true">📎</span>
          <strong>Drag &amp; drop your files here</strong>
          Photos, documents or videos
          <div><button type="button" className="browse" onClick={() => input.current?.click()}>Browse files</button></div>
          <input ref={input} type="file" multiple hidden onChange={(e) => { take(e.target.files); e.target.value = ''; }} />
          <small>Images, PDF, Word/Excel, text/CSV, MP4/MOV · Up to {MAX_FILES} files · 20 MB total</small>
        </div>
        {files.length > 0 && (
          <div className="cfs-chosen">
            {files.map((f) => (
              <span className="cfs-chip" key={`${f.name}-${f.size}`}>{f.name} ({sizeText(f.size)})
                <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles((l) => l.filter((x) => x !== f))}>×</button>
              </span>
            ))}
          </div>
        )}
        <div className="cfs-notes-foot">
          <span>Internal only · Not sent to the customer</span>
          <button type="button" className="cfs-save" disabled={!canSave} onClick={save}>{busy ? 'Saving…' : '💾 Save note & files'}</button>
        </div>
        {notes === null && !error && <s-text color="subdued">Loading notes…</s-text>}
        {notes && notes.length === 0 && <s-text color="subdued">No notes yet.</s-text>}
        {notes?.map((n) => (
          <div className="cfs-note" key={n.id}>
            <div className="cfs-note-head">
              <span className="cfs-avatar">{initials(n.authorName)}</span>
              <b>{n.authorName}</b>
              <small>{noteWhen(n.createdAt)}</small>
            </div>
            {n.text && <p>{linkParts(n.text).map((p, i) => (p.href ? <a key={i} href={p.href} target="_blank" rel="noreferrer">{p.text}</a> : <span key={i}>{p.text}</span>))}</p>}
            {n.files.length > 0 && (
              <div className="cfs-note-files">
                {n.files.map((f) => (f.url
                  ? <a key={f.id} href={f.url} target="_blank" rel="noreferrer">📎 {f.filename} ({sizeText(f.size)})</a>
                  : <span key={f.id}>📎 {f.filename} (processing…)</span>))}
              </div>
            )}
          </div>
        ))}
      </div>
    </s-section>
  );
}
