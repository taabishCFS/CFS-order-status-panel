import { useRef, useState } from 'react';
import LegacyButton from './LegacyButton.jsx';
import { doneText, fileProblem, uploadProforma } from './proforma';
import { sizeText } from './orderNotes';

// Bulk supplier proforma: tick lines (`lineIds`) or orders (`orderIds`), press the button, choose ONE file, and it is linked to all of them.
// It then shows in each order's Supplier Invoice Update box.
export default function ProformaUpload({ lineIds, orderIds, disabled, onDone }) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null); // { tone, text }
  const input = useRef(null);
  const count = (lineIds?.length ?? 0) + (orderIds?.length ?? 0);
  const noun = lineIds ? 'line' : 'order';

  function choose(f) {
    if (!f) return;
    const problem = fileProblem(f);
    if (problem) { setResult({ tone: 'warning', text: problem }); setFile(null); return; }
    setResult(null);
    setFile(f);
  }

  async function send() {
    setBusy(true);
    setResult(null);
    const res = await uploadProforma(file, { lineIds, orderIds });
    setBusy(false);
    if (!res.ok) { setResult({ tone: 'critical', text: res.message }); return; }
    setResult({ tone: 'success', text: doneText(res.data, file.name) });
    setFile(null);
    setOpen(false);
    if (onDone) await onDone();
  }

  return (
    <>
      <LegacyButton tone="navy" disabled={disabled || count === 0 || undefined} onClick={() => { setOpen((v) => !v); setResult(null); }}>Upload proforma</LegacyButton>
      {open && (
        <s-box padding="base" border="base" borderRadius="base">
          <s-stack direction="block" gap="small">
            <s-text type="strong">Supplier proforma invoice for {count} ticked {noun}{count === 1 ? '' : 's'}</s-text>
            <s-text color="subdued">One file is linked to every ticked {noun}. It shows in each order's Supplier Invoice Update box. PDF, image, Word, Excel, CSV or text, 20 MB at most.</s-text>
            <input ref={input} type="file" className="cfs-file" accept=".pdf,.png,.jpg,.jpeg,.gif,.webp,.heic,.doc,.docx,.xls,.xlsx,.csv,.txt" onChange={(e) => choose(e.target.files?.[0])} />
            {file && <s-text>{file.name} ({sizeText(file.size)})</s-text>}
            <s-stack direction="inline" gap="small">
              <LegacyButton tone="navy" disabled={!file} loading={busy} onClick={send}>Upload and link</LegacyButton>
              <LegacyButton tone="grey" disabled={busy} onClick={() => { setOpen(false); setFile(null); }}>Cancel</LegacyButton>
            </s-stack>
          </s-stack>
        </s-box>
      )}
      {result && <s-banner tone={result.tone} dismissible onDismiss={() => setResult(null)}>{result.text}</s-banner>}
    </>
  );
}
