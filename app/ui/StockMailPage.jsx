import { useEffect, useMemo, useRef, useState } from 'react';
import Changes from './StockChanges.jsx';
import LegacyButton from './LegacyButton.jsx';
import TidyTable from './TidyTable.jsx';
import { useStaff } from './useStaff';
import { previewStockFile, startStockFile } from './stockUpdate';
import {
  MAP_FIELDS, STATE_TEXT, addStockMailbox, assignMailFile, bytesText, fetchEarlierMail, ignoreMailFile, loadBackfillStatus, loadOldMappings, loadStockMail, openMailFile, readMailboxesNow, removeStockMailbox, sameMapping,
  runAutoNow, requestFetchNow, saveFetchSwitch, uploadStockFile, saveMailRules, saveMailSwitch, saveStockAuto, saveStockWords,
} from './stockMail';

const input = { font: 'inherit', padding: '4px 6px', border: '1px solid #c9d1d9', borderRadius: 4, maxWidth: '100%' };
const STYLE = `
.sx-tools { display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-end; margin-bottom: 12px; }
.sx-tools label { display: grid; gap: 4px; font-size: 12px; color: #52606d; }
.sx-note { color: #52606d; font-size: 13px; margin: 0 0 10px; }
.sx-row { display: flex; gap: 8px; align-items: center; margin: 4px 0; flex-wrap: wrap; }
.sx-chip { display: inline-block; padding: 2px 8px; border-radius: 10px; color: #fff; font-size: 12px; font-weight: 600; white-space: nowrap; }
.sx-map { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px 14px; margin: 8px 0; }
.sx-map label { display: grid; gap: 3px; font-size: 12px; color: #52606d; }
.sx-map select { font: inherit; font-size: 13px; padding: 5px 7px; border: 1px solid #c9d1d9; border-radius: 4px; }
`;
const STATE_COLOUR = { ready: '#27ae60', guess: '#c25e00', converter: '#c25e00', unmatched: '#c4123f', used: '#8a8f98', ignored: '#8a8f98' };
const FILTERS = { open: 'Waiting', unmatched: 'Not recognised or to check', done: 'Used and ignored', all: 'All' };
const BLANK_MAP = { code: '', onHand: '', status: '', nextDate: '' };
const fmt = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) : '');
const SOURCE_TEXT = { saved: 'the mapping saved for this supplier', auto: 'a guess from the headings (not saved yet)', chosen: 'the columns chosen below (not saved yet)', none: 'no mapping yet' };

// Stock mail: stock lists that arrive by email. Check them, then send them into Stock update.
export default function StockMailPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  // Messages appear where the button was pressed: one entry per place (switch, read, earlier, words, auto, box, files, file:<id>, panel, rules).
  const [notes, setNotes] = useState({});
  const [busy, setBusy] = useState(null);
  const [on, setOn] = useState(false);
  const [filter, setFilter] = useState('open');
  const [days, setDays] = useState('30');
  const [words, setWords] = useState('');
  const [auto, setAuto] = useState(false);
  const [fetchOn, setFetchOn] = useState(false);
  const [up, setUp] = useState({ supplierId: '', file: null });
  const [autoMax, setAutoMax] = useState('');
  const [box, setBox] = useState({ address: '', password: '', host: 'imap.gmail.com' });
  const [pick, setPick] = useState({}); // file id -> supplier id chosen for a file that was not recognised
  const [opened, setOpened] = useState(null); // the file being checked
  const openedRef = useRef(null);
  const [draft, setDraft] = useState(BLANK_MAP);
  const [preview, setPreview] = useState(null);
  const [emailSupplier, setEmailSupplier] = useState(true); // after Apply: email the supplier the products that did not match
  const [ruleId, setRuleId] = useState('');
  const [rule, setRule] = useState({ senders: '', subject: '', files: '', special: false });
  const staff = useStaff();
  const can = staff !== null;

  const reload = async () => {
    const r = await loadStockMail();
    if (r.ok) { setData(r.data); setOn(r.data.on); setWords(r.data.words); setAuto(r.data.auto); setFetchOn(r.data.fetch.on); setAutoMax(r.data.autoMax ? String(r.data.autoMax) : ''); } else setError(r.message);
    return r;
  };
  useEffect(() => { reload(); }, []);

  const files = useMemo(() => {
    const all = data?.files ?? [];
    if (filter === 'all') return all;
    if (filter === 'unmatched') return all.filter((f) => f.state === 'unmatched' || f.state === 'guess');
    if (filter === 'done') return all.filter((f) => f.state === 'used' || f.state === 'ignored');
    return all.filter((f) => f.state === 'ready' || f.state === 'guess' || f.state === 'converter' || f.state === 'unmatched');
  }, [data, filter]);
  const unmatchedCount = (data?.files ?? []).filter((f) => f.state === 'unmatched' || f.state === 'guess').length;

  const say = (key, tone, text) => setNotes((n) => ({ ...n, [key]: { tone, text } }));
  const unsay = (key) => setNotes((n) => { if (!n[key]) return n; const { [key]: _gone, ...rest } = n; return rest; });
  const failAt = (key, res) => say(key, 'critical', res.message);
  const note = (key) => (notes[key] ? <s-banner tone={notes[key].tone} dismissible onDismiss={() => unsay(key)}>{notes[key].text}</s-banner> : null);

  async function saveSwitch() {
    setBusy('switch');
    unsay('switch');
    const res = await saveMailSwitch(on);
    setBusy(null);
    if (!res.ok) { failAt('switch', res); return; }
    say('switch', 'success', on ? 'Saved. Stock mail is on: mail that arrives from now on is read.' : 'Saved. Stock mail is off.');
    await reload();
  }

  async function addBox() {
    setBusy('add');
    unsay('box');
    const res = await addStockMailbox(box.address, box.password, box.host);
    setBusy(null);
    if (!res.ok) { failAt('box', res); return; }
    setBox({ address: '', password: '', host: box.host });
    say('box', 'success', 'Mailbox saved. The password is stored encrypted and is not shown again.');
    await reload();
  }

  async function removeBox(b) {
    setBusy(`box:${b.id}`);
    unsay('box');
    const res = await removeStockMailbox(b.id);
    setBusy(null);
    if (!res.ok) { failAt('box', res); return; }
    await reload();
  }

  async function readNow() {
    setBusy('read');
    unsay('switch');
    const res = await readMailboxesNow();
    setBusy(null);
    if (!res.ok) { failAt('switch', res); return; }
    const d = res.data;
    if (d.off) { say('switch', 'warning', 'Stock mail is off. Switch it on and save first.'); return; }
    const bits = d.mailboxes.map((m) => (m.error ? `${m.address}: ${m.error}` : `${m.address}: ${m.read} mails read, ${m.stored} files kept`));
    say('switch', d.mailboxes.some((m) => m.error) ? 'warning' : 'success', bits.length ? bits.join('. ') : 'No stock mailbox is set up yet.');
    await reload();
  }

  async function saveAuto() {
    setBusy('auto');
    unsay('auto');
    const res = await saveStockAuto({ on: auto, max: autoMax ? Number(autoMax) : null });
    setBusy(null);
    if (!res.ok) { failAt('auto', res); return; }
    say('auto', 'success', auto ? 'Automatic updates are on. Lists that arrive from now on from confirmed suppliers are applied without you.' : 'Automatic updates are off.');
    await reload();
  }

  async function uploadFile() {
    setBusy('upload');
    unsay('upload');
    const res = await uploadStockFile(up.supplierId, up.file);
    setBusy(null);
    if (!res.ok) { failAt('upload', res); return; }
    setUp({ supplierId: up.supplierId, file: null });
    say('upload', 'success', 'Added. It shows in the list as Ready, and the automatic update treats it like mail that just arrived.');
    await reload();
  }

  async function saveFetchOn() {
    setBusy('fetchsw');
    unsay('fetch');
    const res = await saveFetchSwitch(fetchOn);
    setBusy(null);
    if (!res.ok) { failAt('fetch', res); return; }
    say('fetch', 'success', fetchOn ? 'Website fetching is on. The worker collects the files of the suppliers below when they are due.' : 'Website fetching is off.');
    await reload();
  }

  async function fetchNow(s) {
    setBusy(`fetch:${s.id}`);
    unsay('fetch');
    const res = await requestFetchNow(s.id);
    setBusy(null);
    if (!res.ok) { failAt('fetch', res); return; }
    say('fetch', 'success', `${s.name} will be fetched at the worker's next run.`);
    await reload();
  }

  async function runAuto() {
    setBusy('runauto');
    unsay('auto');
    const res = await runAutoNow();
    setBusy(null);
    if (!res.ok) { failAt('auto', res); return; }
    const d = res.data;
    if (d.off) say('auto', 'warning', 'Automatic updates are off. Tick the box, press Save, and make sure Stock updates are switched on.');
    else say('auto', d.held ? 'warning' : 'success', `${d.applied} list${d.applied === 1 ? '' : 's'} applied, ${d.held} held for you (the reason is in the file's note), ${d.setAside ?? 0} older list${d.setAside === 1 ? '' : 's'} set aside.`);
    await reload();
  }

  async function saveWords() {
    setBusy('words');
    unsay('words');
    const res = await saveStockWords(words);
    setBusy(null);
    if (!res.ok) { failAt('words', res); return; }
    say('words', 'success', 'Saved the stock words.');
    await reload();
  }

  async function fetchEarlier() {
    setBusy('earlier');
    unsay('earlier');
    const res = await fetchEarlierMail(Number(days));
    setBusy(null);
    if (!res.ok) { failAt('earlier', res); return; }
    say('earlier', 'info', 'The search has started in the background. Progress shows here; you can keep working.');
    await reload();
  }

  // While the earlier-mail search runs, look again every few seconds; when it ends, say what it found.
  const searching = Boolean(data?.backfill?.running);
  const wasSearching = useRef(false);
  useEffect(() => {
    if (!searching) return undefined;
    // ask for the small status only (every 10 s); the full page data is loaded again once the search has ended
    const t = setInterval(async () => {
      const r = await loadBackfillStatus();
      if (!r.ok) return;
      if (r.data?.running) setData((d) => (d ? { ...d, backfill: r.data } : d));
      else reload();
    }, 10000);
    return () => clearInterval(t);
  }, [searching]);
  useEffect(() => {
    const b = data?.backfill;
    if (wasSearching.current && !searching && b) {
      if (b.error) say('earlier', 'critical', `The search stopped: ${b.error}`);
      else if (b.result && b.result.ok === false) say('earlier', 'critical', b.result.message);
      else {
        const list = b.result?.mailboxes ?? [];
        const bits = list.map((m) => (m.error ? `${m.address}: ${m.error}` : `${m.address}: ${m.found} mails found by the search, ${m.stored} files kept${m.duplicate ? `, ${m.duplicate} already kept` : ''}${m.noMatch ? `, ${m.noMatch} left out because no supplier name, sender or stock word matched` : ''}${m.noFile ? `, ${m.noFile} left out because they had no CSV, Excel or PDF attachment` : ''}${m.found === 0 ? ' (nothing in this mailbox matched the search in that time: try more days)' : ''}${m.more ? ' (more exist: press again with fewer days)' : ''}`));
        say('earlier', list.some((m) => m.error) ? 'warning' : 'success', bits.length ? bits.join('. ') : 'No Gmail mailbox is connected for this store, so there was nothing to search. Connect the support mailboxes on the Support settings page of this store first.');
      }
    }
    wasSearching.current = searching;
  }, [searching, data]);

  async function assign(f) {
    setBusy(`assign:${f.id}`);
    unsay(`file:${f.id}`);
    const res = await assignMailFile(f.id, pick[f.id] ?? f.supplierId);
    setBusy(null);
    if (!res.ok) { failAt(`file:${f.id}`, res); return; }
    say('files', 'success', res.data.moved > 1 ? `Assigned. ${res.data.moved} files from ${f.fromAddr} moved, and mail from it is recognised from now on.` : 'Assigned. Mail from this sender is recognised from now on.');
    await reload();
  }

  async function ignore(f) {
    setBusy(`ignore:${f.id}`);
    unsay(`file:${f.id}`);
    const res = await ignoreMailFile(f.id);
    setBusy(null);
    if (!res.ok) { failAt(`file:${f.id}`, res); return; }
    if (opened?.file.id === f.id) setOpened(null);
    await reload();
  }

  async function open(f) {
    setBusy(`open:${f.id}`);
    unsay(`file:${f.id}`);
    setPreview(null);
    const res = await openMailFile(f.id);
    setBusy(null);
    if (!res.ok) { setOpened(null); failAt(`file:${f.id}`, res); return; }
    unsay(`file:${f.id}`);
    unsay('panel');
    setOpened(res.data);
    setDraft(res.data.mapping ?? BLANK_MAP);
    setTimeout(() => openedRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  }

  async function checkColumns() {
    setBusy('check');
    setPreview(null);
    unsay('panel');
    const res = await openMailFile(opened.file.id, draft);
    setBusy(null);
    if (!res.ok) { failAt('panel', res); return; }
    setOpened(res.data);
  }

  async function saveMapping() {
    setBusy('map');
    unsay('panel');
    const res = await saveMailRules({ supplierId: opened.file.supplierId, mapping: draft });
    if (!res.ok) { setBusy(null); failAt('panel', res); return; }
    const again = await openMailFile(opened.file.id);
    setBusy(null);
    if (again.ok) { setOpened(again.data); setDraft(again.data.mapping ?? draft); }
    say('panel', 'success', `Saved. ${opened.file.supplier} lists are read with these columns from now on.`);
    await reload();
  }

  async function runPreview() {
    setBusy('preview');
    setPreview(null);
    unsay('panel');
    const res = await previewStockFile(opened.file.id);
    setBusy(null);
    if (!res.ok) { failAt('panel', res); return; }
    setPreview(res.data);
  }

  async function apply() {
    setBusy('apply');
    unsay('panel');
    const res = await startStockFile(opened.file.id, emailSupplier);
    setBusy(null);
    if (!res.ok) { failAt('panel', res); return; }
    say('files', 'success', 'The update has started. Progress shows under Recent updates on the Stock update page.');
    setPreview(null);
    setOpened(null);
    await reload();
  }

  async function loadOld() {
    setBusy('old');
    const res = await loadOldMappings();
    setBusy(null);
    if (!res.ok) { failAt('rules', res); return; }
    say('rules', 'success', `Column mappings filled in for ${res.data.mapped} suppliers; ${res.data.special} marked as needing their own converter. Suppliers that already had a mapping were not changed.`);
    await reload();
  }

  const chooseRuleSupplier = (id) => {
    setRuleId(id);
    const s = data?.suppliers.find((x) => x.id === id);
    setRule(s ? { senders: s.senders, subject: s.subject, files: s.files, special: s.special } : { senders: '', subject: '', files: '', special: false });
  };
  const ruleSupplier = data?.suppliers.find((s) => s.id === ruleId);
  const ruleDirty = ruleSupplier && (rule.senders !== ruleSupplier.senders || rule.subject !== ruleSupplier.subject || rule.files !== ruleSupplier.files || rule.special !== ruleSupplier.special);
  async function saveRule() {
    setBusy('rules');
    const res = await saveMailRules({ supplierId: ruleId, ...rule });
    setBusy(null);
    if (!res.ok) { failAt('rules', res); return; }
    say('rules', 'success', `Saved the mail rules of ${ruleSupplier.name}.`);
    await reload();
  }

  const mapDirty = opened && !sameMapping(draft, opened.mapping);
  const canPreview = opened && opened.file.supplierId && !mapDirty && (opened.source === 'saved' || opened.source === 'auto') && opened.rows > 0 && opened.problems.length === 0;
  const nothingToDo = preview && preview.stores.every((s) => s.error || s.readOnly || !s.counts || s.counts.changed + (s.counts.productsChanged ?? 0) === 0);

  return (
    <s-page inlineSize="large" heading="Stock mail">
      <style>{STYLE}</style>
      {error && <s-banner tone="critical" heading="Could not load stock mail">{error}</s-banner>}
      {staff === null && <s-banner tone="warning">Changing stock mail needs a verified Shopify staff sign-in.</s-banner>}

      <s-section heading="Switch and mailboxes">
        <s-stack gap="base">
          <p className="sx-note">Supplier stock lists that arrive by email are kept here instead of becoming support tickets. Mail from a supplier in the Supplier master is recognised by its sender address. Only mail that arrives after you switch this on is read. Nothing is written to Shopify from this page until you press Apply.</p>
          {data && (
            <>
              <label className="sx-row"><input type="checkbox" checked={on} disabled={!can} onChange={(e) => setOn(e.target.checked)} /> <b>Stock mail is on</b></label>
              <div className="sx-row">
                <LegacyButton tone="navy" disabled={!can || on === data.on || busy !== null || undefined} loading={busy === 'switch' || undefined} onClick={saveSwitch}>Save</LegacyButton>
                <LegacyButton tone="grey" disabled={!can || !data.on || busy !== null || undefined} loading={busy === 'read' || undefined} onClick={readNow}>Read the stock mailboxes now</LegacyButton>
              </div>
              {note('switch')}
              <div className="sx-row">
                <span>Fetch earlier stock mail from the connected mailboxes, from the last</span>
                <select style={input} value={days} onChange={(e) => setDays(e.target.value)}>{['7', '14', '30', '60', '90'].map((d) => <option key={d} value={d}>{d} days</option>)}</select>
                <LegacyButton tone="grey" disabled={!can || !data.on || searching || busy !== null || undefined} loading={busy === 'earlier' || searching || undefined} onClick={fetchEarlier}>Fetch earlier stock mail</LegacyButton>
                {searching && <span style={{ color: '#52606d' }}>Searching… {data.backfill.total ? `${data.backfill.processed} of ${data.backfill.total} mails read` : 'looking for mail'}</span>}
              </div>
              {note('earlier')}
              <div className="sx-tools">
                <label>Words that mark a mail as a stock list (subject or file name), separated by commas
                  <input style={{ ...input, width: 360 }} value={words} disabled={!can} onChange={(e) => setWords(e.target.value)} />
                </label>
                <LegacyButton tone="navy" disabled={!can || words === data.words || busy !== null || undefined} loading={busy === 'words' || undefined} onClick={saveWords}>Save words</LegacyButton>
              </div>
              {note('words')}
              <p className="sx-note">A mail from an unknown sender with one of these words, and a supplier's name in the subject, file name or sender, is kept as <b>Check sender</b>. It still becomes a ticket until you confirm the supplier; confirming remembers the sender.</p>
              <div className="sx-tools">
                <label className="sx-row"><input type="checkbox" checked={auto} disabled={!can || !data.on} onChange={(e) => setAuto(e.target.checked)} /> <b>Apply stock lists automatically</b> (from confirmed suppliers only)</label>
                <label>Hold a list back if it would change more than (blank: no limit)
                  <input style={{ ...input, width: 110 }} inputMode="numeric" value={autoMax} disabled={!can || !auto} onChange={(e) => setAutoMax(e.target.value.replace(/[^0-9]/g, ''))} />
                </label>
                <LegacyButton tone="navy" disabled={!can || (auto === data.auto && String(autoMax) === String(data.autoMax ?? '')) || busy !== null || undefined} loading={busy === 'auto' || undefined} onClick={saveAuto}>Save</LegacyButton>
                <LegacyButton tone="grey" disabled={!can || !data.auto || busy !== null || undefined} loading={busy === 'runauto' || undefined} onClick={runAuto}>Run automatic updates now</LegacyButton>
              </div>
              {note('auto')}
              <p className="sx-note">Needs Stock updates switched on (Stock update page). Only lists that arrive after you switch this on are used, only the newest list of each supplier, and only from suppliers you have confirmed. A <b>Check sender</b> guess, a supplier that needs its own converter, unclear columns, no matching codes, or a list over the limit is left for you with a note saying why. Runs every time the mailboxes are read.</p>
              <div><b>Stock mailboxes</b> (read with an app password)</div>
              {data.mailboxes.length === 0 && <s-text color="subdued">None yet. Mail from suppliers that reaches the connected support mailboxes is kept here as well.</s-text>}
              {data.mailboxes.map((m) => (
                <div className="sx-row" key={m.id}>
                  <span>{m.address}</span>
                  <span style={{ color: '#8a8f98' }}>{m.lastPolledAt ? `last read ${fmt(m.lastPolledAt)}` : 'not read yet'}</span>
                  {m.lastError && <span className="sx-chip" style={{ background: '#c4123f' }} title={m.lastError}>Problem: {m.lastError}</span>}
                  <LegacyButton tone="grey" disabled={!can || busy !== null || undefined} loading={busy === `box:${m.id}` || undefined} onClick={() => removeBox(m)}>Remove</LegacyButton>
                </div>
              ))}
              {!data.canStoreSecrets && <s-banner tone="warning">The server has no MAIL_TOKEN_KEY, so an app password cannot be saved. Add it on Render (Environment) first.</s-banner>}
              {note('box')}
              <details>
                <summary>Add a stock mailbox</summary>
                <div className="sx-tools" style={{ marginTop: 10 }}>
                  <label>Email address<input style={{ ...input, width: 240 }} type="email" value={box.address} onChange={(e) => setBox({ ...box, address: e.target.value })} /></label>
                  <label>App password<input style={{ ...input, width: 200 }} type="password" autoComplete="new-password" value={box.password} onChange={(e) => setBox({ ...box, password: e.target.value })} /></label>
                  <label>Mail server<input style={{ ...input, width: 170 }} value={box.host} onChange={(e) => setBox({ ...box, host: e.target.value })} /></label>
                  <LegacyButton tone="navy" disabled={!can || !data.canStoreSecrets || !box.address || !box.password || busy !== null || undefined} loading={busy === 'add' || undefined} onClick={addBox}>Save mailbox</LegacyButton>
                </div>
                <p className="sx-note">Gmail: turn on 2-step verification for the account, then create an app password (Google Account, Security, App passwords). Type the password here, never in a chat. It is stored encrypted and cannot be read back.</p>
              </details>
            </>
          )}
        </s-stack>
      </s-section>

      <s-section heading="Supplier websites (online and scraped)">
        <s-stack gap="base">
          <p className="sx-note">A separate worker program (it runs outside this server, on a timer) logs in to each supplier's website, downloads the stock file and sends it here, where it is treated like mail that just arrived: with <b>Apply stock lists automatically</b> on, it is applied without you. Which suppliers and how often come from the Supplier master (stock source <b>online</b>, frequency). Website logins are kept encrypted and only go to the worker.</p>
          {data && (
            <>
              <div className="sx-tools">
                <label className="sx-row"><input type="checkbox" checked={fetchOn} disabled={!can} onChange={(e) => setFetchOn(e.target.checked)} /> <b>Fetch stock files from supplier websites</b></label>
                <LegacyButton tone="navy" disabled={!can || fetchOn === data.fetch.on || busy !== null || undefined} loading={busy === 'fetchsw' || undefined} onClick={saveFetchOn}>Save</LegacyButton>
              </div>
              {note('fetch')}
              {data.fetch.suppliers.length === 0 ? <s-text color="subdued">No supplier has its stock source set to online on the Supplier master page.</s-text> : (
                <TidyTable maxHeight="50vh">
                  <thead><tr><th>Supplier</th><th>Brand ID</th><th>How often</th><th>Login saved</th><th>Last fetched</th><th>Last attempt</th><th className="tt-act">Actions</th></tr></thead>
                  <tbody>
                    {data.fetch.suppliers.map((s) => (
                      <tr key={s.id}>
                        <td>{s.name}</td><td>{s.brandId ?? ''}</td><td>{s.frequency}</td><td>{s.hasLogin ? 'yes' : 'no'}</td>
                        <td>{s.fetchedAt ? fmt(s.fetchedAt) : 'never'}</td>
                        <td className="tt-clip" title={s.note ?? ''}>{s.now ? 'waiting for the next run' : s.triedAt ? `${fmt(s.triedAt)}: ${s.note ?? ''}` : ''}</td>
                        <td className="tt-act"><LegacyButton tone="grey" disabled={!can || !data.fetch.on || s.now || busy !== null || undefined} loading={busy === `fetch:${s.id}` || undefined} onClick={() => fetchNow(s)}>Fetch at next run</LegacyButton></td>
                      </tr>
                    ))}
                  </tbody>
                </TidyTable>
              )}
            </>
          )}
        </s-stack>
      </s-section>

      <s-section heading="Files that arrived">
        <s-stack gap="base">
          <div className="sx-tools">
            <label>Show
              <select style={input} value={filter} onChange={(e) => setFilter(e.target.value)}>
                {Object.entries(FILTERS).map(([k, l]) => <option key={k} value={k}>{l}{k === 'unmatched' && unmatchedCount ? ` (${unmatchedCount})` : ''}</option>)}
              </select>
            </label>
          </div>
          {note('files')}
          <details>
            <summary>Add a file from your computer (a list sent another way, or a test)</summary>
            <div className="sx-tools" style={{ marginTop: 10 }}>
              <label>Supplier
                <select style={{ ...input, minWidth: 220 }} value={up.supplierId} onChange={(e) => setUp({ ...up, supplierId: e.target.value })}>
                  <option value="">Choose…</option>
                  {(data?.suppliers ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
              <label>File (CSV or Excel)<input type="file" accept=".csv,.txt,.xlsx,.xlsm,.xls,.pdf" onChange={(e) => setUp({ ...up, file: e.target.files?.[0] ?? null })} /></label>
              <LegacyButton tone="navy" disabled={!can || !up.supplierId || !up.file || busy !== null || undefined} loading={busy === 'upload' || undefined} onClick={uploadFile}>Add file</LegacyButton>
            </div>
            {note('upload')}
          </details>
          {data && files.length === 0 && <s-text>No files here.</s-text>}
          {files.length > 0 && (
            <TidyTable>
                <thead><tr><th>Received</th><th>From</th><th>Subject</th><th>File</th><th>Supplier</th><th>State</th><th className="tt-act">Actions</th></tr></thead>
                <tbody>
                  {files.map((f) => (
                    <tr key={f.id}>
                      <td>{fmt(f.receivedAt)}</td><td className="tt-clip" title={f.fromAddr}>{f.fromAddr}</td><td className="tt-clip" title={f.subject}>{f.subject}</td>
                      <td className="tt-clip" title={f.filename}>{f.filename} <span style={{ color: '#8a8f98' }}>{bytesText(f.size)}</span></td>
                      <td className="tt-clip" title={f.supplier ?? ''}>{f.supplier ?? ''}</td>
                      <td style={{ minWidth: 150, paddingRight: 16 }}><span className="sx-chip" style={{ background: STATE_COLOUR[f.state], whiteSpace: 'nowrap', display: 'inline-block' }} title={f.note ?? ''}>{STATE_TEXT[f.state]}</span>{f.usedByName ? ` ${f.usedByName}` : ''}</td>
                      <td className="tt-act">
                        <div className="sx-row" style={{ flexWrap: 'nowrap', margin: 0 }}>
                          {f.state === 'ready' && <LegacyButton tone="navy" disabled={busy !== null || undefined} loading={busy === `open:${f.id}` || undefined} onClick={() => open(f)}>Check and use</LegacyButton>}
                          {f.state === 'converter' && <span style={{ color: '#c25e00' }}>{f.kind === 'pdf' ? 'PDF: needs the brand\'s own converter' : f.kind === 'xls' ? 'Old .xls: save as .xlsx or CSV' : 'This brand needs its own converter'}</span>}
                          {(f.state === 'unmatched' || f.state === 'guess') && (
                            <>
                              <select style={{ ...input, width: 190 }} value={pick[f.id] ?? f.supplierId ?? ''} onChange={(e) => setPick({ ...pick, [f.id]: e.target.value })}>
                                <option value="">Whose list is this?</option>
                                {data.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                              </select>
                              <LegacyButton tone="navy" disabled={!can || !(pick[f.id] ?? f.supplierId) || busy !== null || undefined} loading={busy === `assign:${f.id}` || undefined} onClick={() => assign(f)}>{f.state === 'guess' ? 'Confirm' : 'Assign'}</LegacyButton>
                            </>
                          )}
                          {(f.state === 'ready' || f.state === 'guess' || f.state === 'unmatched' || f.state === 'converter') && <LegacyButton tone="grey" disabled={!can || busy !== null || undefined} loading={busy === `ignore:${f.id}` || undefined} onClick={() => ignore(f)}>Ignore</LegacyButton>}
                        </div>
                        {note(`file:${f.id}`)}
                      </td>
                    </tr>
                  ))}
                </tbody>
            </TidyTable>
          )}
        </s-stack>
      </s-section>

      {opened && (
        <div ref={openedRef} />
      )}
      {opened && (
        <s-section heading={`Check ${opened.file.filename}${opened.file.supplier ? ` (${opened.file.supplier})` : ''}`}>
          <s-stack gap="base">
            <p className="sx-note">This file is read with {SOURCE_TEXT[opened.source]}. Choose which column of the supplier's file is which. The file has {opened.total} rows; {opened.rows} have a product code{opened.skipped ? ` (${opened.skipped} without one are skipped)` : ''}.</p>
            <div className="sx-map">
              {MAP_FIELDS.map((f) => (
                <label key={f.key} title={f.hint}>{f.label}
                  <select value={draft[f.key] ?? ''} onChange={(e) => { setDraft({ ...draft, [f.key]: e.target.value }); setPreview(null); }}>
                    <option value="">— none —</option>
                    {opened.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                  </select>
                </label>
              ))}
            </div>
            {opened.problems.map((p, i) => <s-banner key={i} tone="warning">{p}</s-banner>)}
            <TidyTable maxHeight="40vh">
              <thead><tr>{opened.headers.map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>{opened.sample.map((r, i) => <tr key={i}>{opened.headers.map((h) => <td key={h} className="tt-clip" title={r[h]}>{r[h]}</td>)}</tr>)}</tbody>
            </TidyTable>
            <div className="sx-tools">
              <LegacyButton tone="grey" disabled={!mapDirty || busy !== null || undefined} loading={busy === 'check' || undefined} onClick={checkColumns}>Check these columns</LegacyButton>
              <LegacyButton tone="navy" disabled={!can || !opened.file.supplierId || !draft.code || (!draft.onHand && !draft.status) || (!mapDirty && opened.source === 'saved') || busy !== null || undefined} loading={busy === 'map' || undefined} onClick={saveMapping}>Save these columns for {opened.file.supplier ?? 'the supplier'}</LegacyButton>
              <LegacyButton tone="navy" disabled={!can || !canPreview || busy !== null || undefined} loading={busy === 'preview' || undefined} onClick={runPreview}>Preview</LegacyButton>
              {preview && <LegacyButton tone="navy" disabled={!can || !preview.on || nothingToDo || busy !== null || undefined} loading={busy === 'apply' || undefined} onClick={apply}>Apply to Shopify</LegacyButton>}
              <LegacyButton tone="grey" onClick={() => { setOpened(null); setPreview(null); }}>Close</LegacyButton>
            </div>
            {preview && <label style={{ display: 'block' }}><input type="checkbox" checked={emailSupplier} onChange={(e) => setEmailSupplier(e.target.checked)} /> Email the supplier the products that did not match (only sent when Supplier emails is switched on, on the Supplier master page)</label>}
            {mapDirty && <s-text color="subdued">Press Check these columns to see the row count, then Save these columns. Preview uses the saved columns (or the guess when none are saved).</s-text>}
            {note('panel')}
            {preview && !preview.on && <s-banner tone="warning">Stock updates are switched off on the Stock update page, so Apply is not available.</s-banner>}
            {preview && preview.stores.map((s) => (
              <s-section key={s.shop} heading={`${preview.supplier.name} in ${s.shop}`}>
                {s.readOnly && <s-banner tone="warning">This store is read-only. The list can be previewed, but nothing will be written to it.</s-banner>}
                {s.error ? <s-banner tone="critical">{s.error}</s-banner> : <Changes store={s} />}
              </s-section>
            ))}
          </s-stack>
        </s-section>
      )}

      <s-section heading="Supplier mail rules">
        <s-stack gap="base">
          <p className="sx-note">A supplier is recognised by the address its stock lists come from. Until you type senders here, its Supplier Email ID is used. Type several addresses, or a whole domain such as @supplier.com, separated by semicolons. Subject words are only needed when two brands share one sender.</p>
          <div className="sx-tools">
            <label>Supplier
              <select style={{ ...input, minWidth: 260 }} value={ruleId} onChange={(e) => chooseRuleSupplier(e.target.value)}>
                <option value="">Choose…</option>
                {(data?.suppliers ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}{s.special ? ' (own converter)' : ''}</option>)}
              </select>
            </label>
            <LegacyButton tone="grey" disabled={!can || busy !== null || undefined} loading={busy === 'old' || undefined} onClick={loadOld}>Fill in the old stock tool's column mappings</LegacyButton>
          </div>
          {note('rules')}
          {ruleSupplier && (
            <>
              <div className="sx-tools">
                <label>Senders (addresses or @domains, separated by ;)<input style={{ ...input, width: 360 }} value={rule.senders} placeholder={ruleSupplier.contactEmail ? `Using the Supplier Email ID: ${ruleSupplier.contactEmail}` : 'stock@supplier.com'} onChange={(e) => setRule({ ...rule, senders: e.target.value })} /></label>
                <label>File name starts (separated by ;)<input style={{ ...input, width: 260 }} value={rule.files} placeholder="kaydian-stock" onChange={(e) => setRule({ ...rule, files: e.target.value })} /></label>
                <label>Subject words (optional)<input style={{ ...input, width: 200 }} value={rule.subject} onChange={(e) => setRule({ ...rule, subject: e.target.value })} /></label>
                <label className="sx-row" style={{ alignSelf: 'end' }}><input type="checkbox" checked={rule.special} onChange={(e) => setRule({ ...rule, special: e.target.checked })} /> Needs its own converter</label>
                <LegacyButton tone="navy" disabled={!can || !ruleDirty || busy !== null || undefined} loading={busy === 'rules' || undefined} onClick={saveRule}>Save</LegacyButton>
              </div>
              <s-text color="subdued">Columns: {ruleSupplier.mapping ? MAP_FIELDS.map((f) => `${f.label} = ${ruleSupplier.mapping[f.key] || '—'}`).join('; ') : 'not saved yet (guessed from the file headings when a list arrives).'}</s-text>
            </>
          )}
        </s-stack>
      </s-section>
    </s-page>
  );
}
