import { useCallback, useEffect, useState } from 'react';
import LegacyButton from './LegacyButton.jsx';
import { useStaff } from './useStaff';
import { addDepartment, addMailbox, addRule, gmailCheck, gmailConnectUrl, gmailDisconnect, loadSupportSettings, removeRule, saveDepartment, saveMailbox, saveReplyTemplates, saveSignature, saveTicketAlert, when } from './support';

// Support settings: which mailboxes the team reads, and for each department the staff who work it and the words that sort mail into it.
export default function SupportSettingsPage() {
  const staff = useStaff();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notes, setNotes] = useState({}); // the answer to a save, shown inside the box that was saved
  const [busy, setBusy] = useState(null);
  const [edits, setEdits] = useState({});
  const [rule, setRule] = useState({ kind: 'sender', pattern: '', note: '' });
  const [newBox, setNewBox] = useState({ address: '', name: '', queue: 'support', defaultDepartment: '' });
  const [alertTo, setAlertTo] = useState(null);
  const [templates, setTemplates] = useState(null); // the ready-made replies being edited
  const [sig, setSig] = useState(null); // the signature details being edited
  const [newDept, setNewDept] = useState({ name: '', queue: 'support' });

  const load = useCallback(async () => {
    const r = await loadSupportSettings();
    if (r.ok) { setData(r.data); setError(null); setEdits({}); setAlertTo((cur) => (cur === null ? r.data.alertTo ?? '' : cur)); setTemplates((cur) => (cur === null ? (r.data.replyTemplates ?? []).map((t) => ({ ...t })) : cur)); setSig((cur) => (cur === null && r.data.signature ? JSON.parse(JSON.stringify(r.data.signature)) : cur)); } else setError(r.message);
  }, []);
  useEffect(() => { load(); }, [load]);
  // Connecting Gmail happens in another tab: when the person comes back to this one, read the mailboxes again so they show as connected.
  useEffect(() => { const again = () => { if (document.visibilityState === 'visible') load(); }; document.addEventListener('visibilitychange', again); window.addEventListener('focus', again); return () => { document.removeEventListener('visibilitychange', again); window.removeEventListener('focus', again); }; }, [load]);

  const dep = (d) => ({ name: d.name, keywords: d.keywords.join(', '), staffIds: d.staffIds, active: d.active, ...(edits[d.id] ?? {}) });
  const setDep = (d, patch) => setEdits((e) => ({ ...e, [d.id]: { ...dep(d), ...patch } }));
  const box = (m) => ({ name: m.name, teamName: m.teamName ?? '', defaultDepartment: m.defaultDepartment ?? '', active: m.active, ...(edits[m.id] ?? {}) });
  const setBox = (m, patch) => setEdits((e) => ({ ...e, [m.id]: { ...box(m), ...patch } }));

  // Google's sign-in cannot be shown inside Shopify's frame, so it opens in a new tab (opened first, so the browser allows it).
  async function connectGmail(m) {
    const tab = window.open('', '_blank');
    setBusy(`gmail-${m.id}`);
    setNotes((n) => ({ ...n, [m.id]: null }));
    const r = await gmailConnectUrl(m.id);
    setBusy(null);
    if (!r.ok) { tab?.close(); setNotes((n) => ({ ...n, [m.id]: { tone: 'critical', text: r.message } })); return; }
    if (tab) tab.location.href = r.data.url;
    else setNotes((n) => ({ ...n, [m.id]: { tone: 'warning', text: 'Your browser blocked the new tab. Allow pop-ups for this page and press the button again.' } }));
  }
  // `where` is the box the answer appears in (defaults to the button's own key).
  async function run(key, call, text, where = key) {
    setBusy(key);
    setNotes((n) => ({ ...n, [where]: null }));
    const res = await call();
    setBusy(null);
    if (!res.ok) { setNotes((n) => ({ ...n, [where]: { tone: 'critical', text: res.message } })); return; }
    await load();
    setNotes((n) => ({ ...n, [where]: { tone: 'success', text } }));
  }
  const Note = ({ at }) => (notes[at] ? <s-banner tone={notes[at].tone} dismissible onDismiss={() => setNotes((n) => ({ ...n, [at]: null }))}>{notes[at].text}</s-banner> : null);

  async function newRule() {
    await run('rule', () => addRule(rule), 'Rule added.');
    setRule((r) => ({ ...r, pattern: '', note: '' }));
  }

  async function createBox() {
    await run('newbox', () => addMailbox(newBox), 'Mailbox added.');
    setNewBox((b) => ({ ...b, address: '', name: '' }));
  }
  async function createDept() {
    await run('newdept', () => addDepartment(newDept), 'Department added.');
    setNewDept((d) => ({ ...d, name: '' }));
  }

  const verified = Boolean(staff);
  return (
    <s-page inlineSize="base" heading="Support settings">
      <style>{`.ss-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,380px),1fr));gap:12px;align-items:start}.ss-card{border:1px solid #dcdcdc;border-radius:8px;padding:12px;display:grid;gap:8px;background:#fff}.ss-note{max-width:78ch;color:#3d4852;font-size:13px;line-height:1.45;margin:0}.ss-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.ss-narrow{max-width:560px}`}</style>
      {error && <s-banner tone="critical" heading="Could not load the settings">{error}</s-banner>}
      <s-section heading="Unanswered tickets">
        <s-stack gap="base">
          <p className="ss-note">A ticket nobody has answered for more than 24 hours is flagged in red, and appears in the Flagged tab (managers only). Every day the admin addresses below get one email listing each staff member and their tickets unanswered for more than 24 hours. Separate addresses with commas.</p>
          <div className="ss-narrow"><s-text-field label="Send the daily list to (email addresses, separated by commas)" value={alertTo ?? ''} onInput={(e) => setAlertTo(e.currentTarget.value)} /></div>
          <div><LegacyButton tone="navy" onClick={() => run('alert', () => saveTicketAlert(alertTo ?? ''), 'Saved.')} loading={busy === 'alert' || undefined} disabled={!verified || undefined}>Save</LegacyButton></div>
          <Note at="alert" />
        </s-stack>
      </s-section>
      <s-section heading="Ready-made replies">
        <s-stack gap="base">
          <p className="ss-note">Staff can insert one of these into a reply, then change it before sending. Use {'{name}'} for the customer's first name, {'{fullname}'} for the whole name and {'{order}'} for the order number. The "Kind regards" line, the staff name and the team signature are added when the reply is sent, so leave them out.</p>
          <div className="ss-grid">
          {(templates ?? []).map((t, i) => (
            <div key={t.id || i} className="ss-card">
              <s-text-field label="Name" value={t.name} onInput={(ev) => { const v = ev.currentTarget.value; setTemplates((l) => l.map((x, j) => (j === i ? { ...x, name: v } : x))); }} />
              <s-text-area label="Reply" rows="6" value={t.text} onInput={(ev) => { const v = ev.currentTarget.value; setTemplates((l) => l.map((x, j) => (j === i ? { ...x, text: v } : x))); }} />
              <div><LegacyButton tone="red" onClick={() => setTemplates((l) => l.filter((_, j) => j !== i))} disabled={!verified || undefined}>Remove</LegacyButton></div>
            </div>
          ))}
          </div>
          {templates !== null && templates.length === 0 && <s-text color="subdued">No ready-made replies yet.</s-text>}
          <s-stack direction="inline" gap="base">
            <LegacyButton tone="grey" onClick={() => setTemplates((l) => [...(l ?? []), { id: '', name: '', text: '' }])} disabled={!verified || undefined}>Add a reply</LegacyButton>
            <LegacyButton tone="navy" onClick={() => run('templates', async () => { const r = await saveReplyTemplates(templates ?? []); if (r.ok) setTemplates(null); return r; }, 'Saved.')} loading={busy === 'templates' || undefined} disabled={!verified || undefined}>Save replies</LegacyButton>
          </s-stack>
          <Note at="templates" />
        </s-stack>
      </s-section>
      <s-section heading="Reply signature">
        <s-stack gap="base">
          <p className="ss-note">The block under "Kind regards" and the staff member's first name in every reply. The team name comes from each mailbox (see Mailboxes); the email line is the mailbox's own address; the logo is the default site's (Settings &gt; Site details). Pictures need a public https:// link (upload them in Shopify Files and copy the link).</p>
          {sig && (
            <div className="ss-grid">
              <div className="ss-card">
                <s-text-field label="Company name" value={sig.company} onInput={(ev) => { const v = ev.currentTarget.value; setSig((x) => ({ ...x, company: v })); }} />
                <s-text-field label="Phone" value={sig.phone} onInput={(ev) => { const v = ev.currentTarget.value; setSig((x) => ({ ...x, phone: v })); }} />
                <s-text-field label="Web address" value={sig.web} onInput={(ev) => { const v = ev.currentTarget.value; setSig((x) => ({ ...x, web: v })); }} />
                <s-text-field label="Address" value={sig.address} onInput={(ev) => { const v = ev.currentTarget.value; setSig((x) => ({ ...x, address: v })); }} />
                <s-text-field label="Opening hours" value={sig.hours} onInput={(ev) => { const v = ev.currentTarget.value; setSig((x) => ({ ...x, hours: v })); }} />
              </div>
              <div className="ss-card">
                <s-text-area label="Legal disclaimer" rows="8" value={sig.disclaimer} onInput={(ev) => { const v = ev.currentTarget.value; setSig((x) => ({ ...x, disclaimer: v })); }} />
              </div>
              {[['social', 'Social media icons'], ['badges', 'Award badges']].map(([key, label]) => (
                <div key={key} className="ss-card">
                  <strong>{label}</strong>
                  {sig[key].map((p, i) => (
                    <div key={i} style={{ display: 'grid', gap: 6, borderTop: '1px solid #ececec', paddingTop: 8 }}>
                      <s-text-field label="Picture link (https://)" value={p.src} onInput={(ev) => { const v = ev.currentTarget.value; setSig((x) => ({ ...x, [key]: x[key].map((q, j) => (j === i ? { ...q, src: v } : q)) })); }} />
                      <s-text-field label="Opens this page when clicked (optional)" value={p.href} onInput={(ev) => { const v = ev.currentTarget.value; setSig((x) => ({ ...x, [key]: x[key].map((q, j) => (j === i ? { ...q, href: v } : q)) })); }} />
                      <div className="ss-row">
                        <div style={{ width: 200 }}><s-text-field label="Description" value={p.alt} onInput={(ev) => { const v = ev.currentTarget.value; setSig((x) => ({ ...x, [key]: x[key].map((q, j) => (j === i ? { ...q, alt: v } : q)) })); }} /></div>
                        <div style={{ width: 90 }}><s-text-field label="Width" value={p.width ?? ''} onInput={(ev) => { const v = ev.currentTarget.value; setSig((x) => ({ ...x, [key]: x[key].map((q, j) => (j === i ? { ...q, width: v } : q)) })); }} /></div>
                        <div style={{ width: 90 }}><s-text-field label="Height" value={p.height ?? ''} onInput={(ev) => { const v = ev.currentTarget.value; setSig((x) => ({ ...x, [key]: x[key].map((q, j) => (j === i ? { ...q, height: v } : q)) })); }} /></div>
                        <LegacyButton tone="red" onClick={() => setSig((x) => ({ ...x, [key]: x[key].filter((_, j) => j !== i) }))} disabled={!verified || undefined}>Remove</LegacyButton>
                      </div>
                    </div>
                  ))}
                  <div><LegacyButton tone="grey" onClick={() => setSig((x) => ({ ...x, [key]: [...x[key], { src: '', href: '', alt: '', width: null, height: null }] }))} disabled={!verified || undefined}>Add a picture</LegacyButton></div>
                </div>
              ))}
            </div>
          )}
          <div><LegacyButton tone="navy" onClick={() => run('signature', async () => { const r = await saveSignature(sig); if (r.ok) setSig(null); return r; }, 'Saved.')} loading={busy === 'signature' || undefined} disabled={!verified || !sig || undefined}>Save signature</LegacyButton></div>
          <Note at="signature" />
        </s-stack>
      </s-section>
      <s-section heading="Mailboxes">
        <s-stack gap="base">
          <p className="ss-note">The addresses the team reads. Customers can write to any address about anything, so leave the default department on “Sort by the words in the email” unless a mailbox is only for one topic. A mailbox with a default department puts every ticket from it in that department. Press Connect Gmail on each mailbox (signed in to that mailbox's Gmail) so its new mail arrives as tickets by itself; old mail is not imported.</p>
          <div className="ss-grid">
          {(data?.mailboxes ?? []).map((m) => {
            const e = box(m);
            return (
              <div key={m.id} className="ss-card">
                <div><strong>{m.address}</strong> <span style={{ color: '#52606d' }}>· {m.queue === 'sales' ? 'sales enquiries' : 'support'} · {m.connection === 'none' ? 'not connected' : m.connection === 'gmail' ? 'Gmail connected' : m.connection === 'gmail_error' ? 'Gmail sign-in no longer works: reconnect' : `connected (${m.connection})`}{m.lastPolledAt ? ` · last read ${when(m.lastPolledAt)}` : ''}</span></div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))', gap: 10 }}>
                  <s-text-field label="Name" value={e.name} onInput={(ev) => setBox(m, { name: ev.currentTarget.value })} />
                  <s-text-field label="Team name in the reply signature" placeholder={m.name} value={e.teamName} onInput={(ev) => setBox(m, { teamName: ev.currentTarget.value })} />
                  <s-select label="Default department" value={e.defaultDepartment} onChange={(ev) => setBox(m, { defaultDepartment: ev.currentTarget.value })}>
                    <s-option value="">Sort by the words in the email</s-option>
                    {data.departments.map((d) => <s-option key={d.id} value={d.name}>{d.name}</s-option>)}
                  </s-select>
                  <s-select label="Read this mailbox" value={e.active ? 'yes' : 'no'} onChange={(ev) => setBox(m, { active: ev.currentTarget.value === 'yes' })}>
                    <s-option value="yes">Yes</s-option><s-option value="no">No</s-option>
                  </s-select>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><LegacyButton tone="navy" onClick={() => run(m.id, () => saveMailbox({ id: m.id, ...e }), `${m.address} saved.`)} loading={busy === m.id || undefined} disabled={!verified || undefined}>Save mailbox</LegacyButton>
                  <LegacyButton tone="green" onClick={() => connectGmail(m)} loading={busy === `gmail-${m.id}` || undefined} disabled={!verified || undefined}>{m.connection === 'none' ? 'Connect Gmail' : 'Reconnect Gmail'}</LegacyButton>
                  {m.connection === 'gmail' && <LegacyButton tone="grey" onClick={() => run(`chk-${m.id}`, () => gmailCheck(m.id), 'Mail checked.', m.id)} loading={busy === `chk-${m.id}` || undefined} disabled={!verified || undefined}>Check mail now</LegacyButton>}
                  {m.connection !== 'none' && <LegacyButton tone="grey" onClick={() => run(`off-${m.id}`, () => gmailDisconnect(m.id), `${m.address} disconnected.`, m.id)} loading={busy === `off-${m.id}` || undefined} disabled={!verified || undefined}>Disconnect</LegacyButton>}
                </div>
                <Note at={m.id} />
              </div>
            );
          })}
          </div>
          <div className="ss-card ss-narrow" style={{ borderStyle: 'dashed' }}>
            <strong>Add a mailbox</strong>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <s-text-field label="Address" value={newBox.address} onInput={(ev) => setNewBox((b) => ({ ...b, address: ev.currentTarget.value }))} />
              <s-text-field label="Name" value={newBox.name} onInput={(ev) => setNewBox((b) => ({ ...b, name: ev.currentTarget.value }))} />
              <s-select label="Kind" value={newBox.queue} onChange={(ev) => setNewBox((b) => ({ ...b, queue: ev.currentTarget.value }))}>
                <s-option value="support">Support</s-option><s-option value="sales">Sales enquiries</s-option>
              </s-select>
              <s-select label="Default department" value={newBox.defaultDepartment} onChange={(ev) => setNewBox((b) => ({ ...b, defaultDepartment: ev.currentTarget.value }))}>
                <s-option value="">Sort by the words in the email</s-option>
                {(data?.departments ?? []).map((d) => <s-option key={d.id} value={d.name}>{d.name}</s-option>)}
              </s-select>
            </div>
            <div><LegacyButton tone="navy" onClick={createBox} loading={busy === 'newbox' || undefined} disabled={!verified || !newBox.address.trim() || undefined}>Add mailbox</LegacyButton></div>
            <Note at="newbox" />
          </div>
        </s-stack>
      </s-section>
      <s-section heading="Mail that never becomes a ticket">
        <s-stack gap="base">
          <p className="ss-note">Suppliers, carriers, newsletters and our own order emails are not customers. Add a sender (an address such as news@shop.com, or a whole domain such as shop.com) or words in the subject. Mail from our own addresses, no-reply senders and bulk mail is already skipped.</p>
          <div className="ss-narrow" style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 10 }}>
            <s-select label="Rule on" value={rule.kind} onChange={(e) => setRule((r) => ({ ...r, kind: e.currentTarget.value }))}>
              <s-option value="sender">Sender (address or domain)</s-option><s-option value="subject">Words in the subject</s-option>
            </s-select>
            <s-text-field label={rule.kind === 'sender' ? 'Address or domain' : 'Words'} value={rule.pattern} onInput={(e) => setRule((r) => ({ ...r, pattern: e.currentTarget.value }))} />
            <s-text-field label="Note (optional)" value={rule.note} onInput={(e) => setRule((r) => ({ ...r, note: e.currentTarget.value }))} />
          </div>
          <div><LegacyButton tone="navy" onClick={newRule} loading={busy === 'rule' || undefined} disabled={!verified || !rule.pattern.trim() || undefined}>Add rule</LegacyButton></div>
          <Note at="rule" />
          {(data?.rules ?? []).length === 0 && <s-text color="subdued">No rules yet.</s-text>}
          {(data?.rules ?? []).map((r) => (
            <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', borderTop: '1px solid #ececec', paddingTop: 8 }}>
              <span><strong>{r.kind === 'sender' ? 'Sender' : 'Subject'}</strong> {r.pattern}{r.note ? <span style={{ color: '#52606d' }}> · {r.note}</span> : null}</span>
              <LegacyButton tone="grey" onClick={() => run(`rm-${r.id}`, () => removeRule(r.id), 'Rule removed.', 'rule')} loading={busy === `rm-${r.id}` || undefined} disabled={!verified || undefined}>Remove</LegacyButton>
            </div>
          ))}
        </s-stack>
      </s-section>
      <s-section heading="Departments">
        <s-stack gap="base">
          <p className="ss-note">A new ticket goes to whoever has the fewest tickets still to do (New, Open or Pending) among the people ticked for its department. If nobody is ticked for the department, it goes to whoever has the fewest among all staff. A customer's follow-up stays with the same person. Staff can always give a ticket to someone else from the list or the ticket page. Keywords are matched in the subject and the text; the subject counts double. Separate them with commas.</p>
          <div className="ss-grid">
          {(data?.departments ?? []).map((d) => {
            const e = dep(d);
            return (
              <div key={d.id} className="ss-card">
                <div><span style={{ color: '#52606d' }}>{d.queue === 'sales' ? 'Sales enquiries' : 'Support'}</span></div>
                <s-text-field label="Name (renaming also renames it on its tickets)" value={e.name} onInput={(ev) => setDep(d, { name: ev.currentTarget.value })} />
                <s-text-field label="Keywords" value={e.keywords} onInput={(ev) => setDep(d, { keywords: ev.currentTarget.value })} />
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>Staff who work this department</div>
                  {(data.staff ?? []).length === 0 && <s-text color="subdued">People appear here after they have opened the app once.</s-text>}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 18px' }}>
                    {data.staff.map((s) => (
                      <label key={s.staffId} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 14 }}>
                        <input type="checkbox" checked={e.staffIds.includes(s.staffId)} onChange={(ev) => setDep(d, { staffIds: ev.target.checked ? [...e.staffIds, s.staffId] : e.staffIds.filter((x) => x !== s.staffId) })} />
                        {s.name}
                      </label>
                    ))}
                  </div>
                </div>
                <div className="ss-row" style={{ justifyContent: 'space-between' }}>
                  <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 14 }}>
                    <input type="checkbox" checked={e.active} onChange={(ev) => setDep(d, { active: ev.target.checked })} /> In use
                  </label>
                  <LegacyButton tone="navy" onClick={() => run(d.id, () => saveDepartment({ id: d.id, ...e }), `${d.name} saved.`)} loading={busy === d.id || undefined} disabled={!verified || undefined}>Save department</LegacyButton>
                </div>
                <Note at={d.id} />
              </div>
            );
          })}
          </div>
          <div className="ss-card ss-narrow" style={{ borderStyle: 'dashed' }}>
            <strong>Add a department</strong>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <s-text-field label="Name" value={newDept.name} onInput={(ev) => setNewDept((d) => ({ ...d, name: ev.currentTarget.value }))} />
              <s-select label="Kind" value={newDept.queue} onChange={(ev) => setNewDept((d) => ({ ...d, queue: ev.currentTarget.value }))}>
                <s-option value="support">Support</s-option><s-option value="sales">Sales enquiries</s-option>
              </s-select>
            </div>
            <div><LegacyButton tone="navy" onClick={createDept} loading={busy === 'newdept' || undefined} disabled={!verified || !newDept.name.trim() || undefined}>Add department</LegacyButton></div>
            <Note at="newdept" />
          </div>
        </s-stack>
      </s-section>
    </s-page>
  );
}
