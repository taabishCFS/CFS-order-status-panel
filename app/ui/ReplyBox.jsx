import { useEffect, useState } from 'react';
import LegacyButton from './LegacyButton.jsx';
import { fillTemplate, loadSupportSettings, sendTicketReply } from './support';

// The reply form for one ticket, used on the ticket page and on the order page. A ready-made reply (from Support settings) can be
// inserted and edited before sending. The reply goes out from the ticket's mailbox in the same email thread, with the team signature.
export default function ReplyBox({ ticketId, customerName, customerEmail, orderName, mailbox, verified, onSent, id }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [pick, setPick] = useState('');
  useEffect(() => { loadSupportSettings().then((r) => { if (r.ok) setTemplates(r.data.replyTemplates ?? []); }); }, []);

  function insert(tid) {
    setPick('');
    const t = templates.find((x) => x.id === tid);
    if (!t) return;
    const filled = fillTemplate(t.text, { name: customerName, order: orderName });
    setText((cur) => (cur.trim() ? `${cur.trimEnd()}\n\n${filled}` : filled));
  }
  async function send() {
    setBusy(true);
    setNotice(null);
    const res = await sendTicketReply(ticketId, text);
    setBusy(false);
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
    setText('');
    setNotice({ tone: 'success', text: 'Reply sent. The ticket is now Pending.' });
    if (onSent) await onSent();
  }

  return (
    <div id={id} style={{ display: 'grid', gap: 8, border: '1px solid #c9ced6', borderRadius: 8, padding: 12 }}>
      {notice && <s-banner tone={notice.tone} dismissible onDismiss={() => setNotice(null)}>{notice.text}</s-banner>}
      {templates.length > 0 && (
        <s-select label="Insert a ready-made reply" value={pick} onChange={(e) => insert(e.currentTarget.value)}>
          <s-option value="">Choose a template</s-option>
          {templates.map((t) => <s-option key={t.id} value={t.id}>{t.name}</s-option>)}
        </s-select>
      )}
      <s-text-area label={`Reply to ${customerName || customerEmail}`} rows="6" value={text} onInput={(e) => setText(e.currentTarget.value)} />
      <s-text color="subdued">Sent from {mailbox ?? 'the ticket mailbox'} in the same email thread, with "Kind regards" and your first name, then the Customer Service Team signature. Nothing goes out while email is off, and in test mode only to the test addresses.</s-text>
      <div><LegacyButton tone="navy" onClick={send} loading={busy || undefined} disabled={!verified || !text.trim() || undefined}>Send reply</LegacyButton></div>
    </div>
  );
}
