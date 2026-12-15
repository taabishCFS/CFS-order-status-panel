import LegacyButton from './LegacyButton.jsx';
import { useEffect, useRef, useState } from 'react';
import { loadDraft, loadTemplateList, sendDraft } from './composeEmail';

// The legacy Email box: pick a template (or start blank), edit the message with the toolbar, then Send to the customer.
const CSS = `
.cfs-mail { display: flex; flex-direction: column; gap: 10px; }
.cfs-mail select, .cfs-mail input[type=text] { width: 100%; box-sizing: border-box; padding: 8px 10px; border: 1px solid #c9ced6; border-radius: 6px; font: inherit; }
.cfs-mail-bar { display: flex; gap: 4px; flex-wrap: wrap; }
.cfs-mail-bar button { border: 1px solid #c9ced6; background: #fff; border-radius: 4px; min-width: 30px; padding: 4px 8px; cursor: pointer; font: inherit; }
.cfs-mail-edit { min-height: 180px; max-height: 420px; overflow: auto; border: 1px solid #c9ced6; border-radius: 6px; padding: 10px; background: #fff; }
.cfs-mail-foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.cfs-mail-foot span { font-size: 11px; color: #5b6878; }
.cfs-send { background: #b9444f; color: #fff; border: 1px solid #9e3943; border-radius: 6px; padding: 10px 18px; font-weight: 700; font-size: 12px; cursor: pointer; }
.cfs-send:disabled { opacity: .45; cursor: not-allowed; }
`;

const TOOLS = [['bold', '𝐁'], ['italic', '𝐼'], ['underline', 'U̲'], ['insertUnorderedList', '• List'], ['insertOrderedList', '1. List'], ['removeFormat', 'Clear']];

export default function EmailComposer({ id, verified, canSend, emails, setNotice, slot }) {
  const [templates, setTemplates] = useState([]);
  const [choice, setChoice] = useState('');
  const [to, setTo] = useState(null);
  const [subject, setSubject] = useState('');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const editor = useRef(null);
  const key = useRef(crypto.randomUUID());

  useEffect(() => { loadTemplateList().then(setTemplates); }, []);

  async function start(templateKey) {
    setChoice(templateKey);
    setError(null);
    const res = await loadDraft(id, templateKey || null);
    if (!res.ok) { setError(res.message); return; }
    setTo(res.data.to);
    setSubject(res.data.subject);
    setOpen(true);
    // The editor mounts on the next paint; fill it then.
    requestAnimationFrame(() => { if (editor.current) editor.current.innerHTML = res.data.html; });
  }
  const run = (cmd) => { editor.current?.focus(); document.execCommand(cmd); };
  const link = () => {
    const url = window.prompt('Link address (https://…)');
    if (url) { editor.current?.focus(); document.execCommand('createLink', false, url); }
  };

  async function send() {
    setBusy(true);
    setError(null);
    const res = await sendDraft(id, subject, editor.current?.innerHTML ?? '', key.current);
    setBusy(false);
    if (!res.ok) { setError(res.message); return; }
    const customer = res.data.find((r) => r.kind === 'customer');
    if (customer?.status === 'skipped') setNotice?.({ tone: 'warning', text: 'No email was sent: this order has no customer email address.' });
    else setNotice?.({ tone: 'success', text: `Email to ${customer?.recipient ?? 'the customer'} is on its way: see the Emails list.` });
    key.current = crypto.randomUUID();
    setOpen(false);
    setChoice('');
    await emails.reload();
    setTimeout(() => emails.reload(), 4000);
  }

  const canPress = Boolean(verified) && canSend && !busy && subject.trim();
  return (
    <s-section heading="Email customer">
      <style>{CSS}</style>
      <div className="cfs-mail">
        {error && <s-banner tone="critical" dismissible onDismiss={() => setError(null)}>{error}</s-banner>}
        {!verified && <s-banner tone="warning">Sending email needs a verified Shopify staff sign-in.</s-banner>}
        <select aria-label="Email template" value={choice} onChange={(e) => start(e.target.value)}>
          <option value="">{open ? 'Change template…' : 'Select a template, or write a new email…'}</option>
          <option value="">Blank email (greeting only)</option>
          {templates.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}
        </select>
        {!open && <LegacyButton tone="navy" onClick={() => start('')}>Write a new email</LegacyButton>}
        {open && (
          <>
            <s-text>To: {to ?? 'no email address on this order'}</s-text>
            <input type="text" aria-label="Subject" placeholder="Subject" value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} />
            <div className="cfs-mail-bar">
              {TOOLS.map(([cmd, label]) => <button type="button" key={cmd} onMouseDown={(e) => e.preventDefault()} onClick={() => run(cmd)}>{label}</button>)}
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={link}>Link</button>
            </div>
            <div className="cfs-mail-edit" ref={editor} contentEditable suppressContentEditableWarning role="textbox" aria-label="Message" />
            <div className="cfs-mail-foot">
              <span>Sent inside the normal email layout. Replies go to customer services.</span>
              <button type="button" className="cfs-send" disabled={!canPress} onClick={send}>{busy ? 'Sending…' : '✉ SEND'}</button>
            </div>
          </>
        )}
        {slot}
      </div>
    </s-section>
  );
}
