import { useEffect, useState } from 'react';
import { PageBar, usePaged } from './usePaged.jsx';
import { SUPER_ADMIN, allowedText, findStaff, loadPermissions, savePermissions, toggleKey } from './permissions';

// Who may do the restricted actions. Until a manager exists everyone can do everything; ticking "Manage permissions" for someone switches the rules on.
export default function PermissionsPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(null);
  const [open, setOpen] = useState(() => new Set()); // people whose tick-list is showing
  const [q, setQ] = useState('');
  const flip = (id) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function load() {
    const res = await loadPermissions();
    if (res.ok) { setData(res.data); setError(null); } else setError(res.message);
  }
  useEffect(() => { load(); }, []);

  async function toggle(person, key) {
    setBusy(person.staffId + key);
    const res = await savePermissions(person.staffId, toggleKey(person.keys, key));
    setBusy(null);
    setNotice(res.ok ? { tone: 'success', text: `Saved ${person.name}.` } : { tone: 'critical', text: res.message });
    load();
  }

  const people = usePaged(data ? findStaff(data.staff, q) : []);
  const me = data?.me;
  return (
    <s-page inlineSize="large" heading="Permissions">
      <s-button slot="secondary-actions" href="/dashboard">Dashboard</s-button>
      {error && <s-banner tone="critical" heading="Could not load permissions">{error}</s-banner>}
      {notice && <s-banner tone={notice.tone} dismissible onDismiss={() => setNotice(null)}>{notice.text}</s-banner>}
      {me && !me.restricted && <s-banner tone="warning" heading="Nobody is restricted yet">Everyone can do everything. Tick Manage permissions for the people who should run this page; from then on each person can only do what is ticked for them. Tick it for yourself first.</s-banner>}
      {me && !me.canManage && <s-banner tone="info">Only a manager can change permissions. You can do: {me.keys.length ? data.permissions.filter((p) => me.keys.includes(p.key)).map((p) => p.label).join(', ') : 'none of the restricted actions'}.</s-banner>}
      {me?.canManage && (
        <s-section heading="Staff">
          <s-stack gap="base">
            <s-text>People appear here after they open the app once. Click a person to see and change what they can do.</s-text>
            {data.staff.length === 0 && <s-text>Nobody has opened the app yet.</s-text>}
            {data.staff.length > 5 && <s-search-field label="Find a person" labelAccessibilityVisibility="exclusive" placeholder="Find a person" value={q} onInput={(e) => setQ(e.currentTarget.value)} />}
            <PageBar pg={people} />
            {people.items.map((person) => {
              const isOpen = open.has(person.staffId);
              return (
                <s-box key={person.staffId} padding="base" borderWidth="base" borderRadius="base">
                  <s-stack gap="small-200">
                    <s-clickable onClick={() => flip(person.staffId)} accessibilityLabel={`${isOpen ? 'Hide' : 'Show'} the permissions of ${person.name}`}>
                      <s-stack direction="inline" gap="base" alignItems="center" justifyContent="space-between">
                        <s-stack direction="inline" gap="small" alignItems="center">
                          <s-text type="strong">{person.name}{person.staffId === me.id ? ' (you)' : ''}</s-text>
                          {person.keys.includes(SUPER_ADMIN) ? <s-badge tone="success">Super admin</s-badge> : person.keys.includes('manage_permissions') && <s-badge tone="info">Manager</s-badge>}
                        </s-stack>
                        <s-text color="subdued">{`${allowedText(person.keys, data.permissions)} ${isOpen ? '▲' : '▼'}`}</s-text>
                      </s-stack>
                    </s-clickable>
                    {isOpen && (
                      <s-checkbox label="Super admin - Can do everything, including any permission added later. Tick this to grant all of the permissions below at once." checked={person.keys.includes(SUPER_ADMIN)} disabled={busy !== null || undefined} onChange={() => toggle(person, SUPER_ADMIN)} />
                    )}
                    {isOpen && data.permissions.map((p) => (
                      <s-checkbox key={p.key} label={`${p.label} - ${p.detail}`} checked={person.keys.includes(SUPER_ADMIN) || person.keys.includes(p.key)} disabled={busy !== null || person.keys.includes(SUPER_ADMIN) || undefined} onChange={() => toggle(person, p.key)} />
                    ))}
                  </s-stack>
                </s-box>
              );
            })}
            {q.trim() && findStaff(data.staff, q).length === 0 && <s-text color="subdued">Nobody matches that name.</s-text>}
          </s-stack>
        </s-section>
      )}
    </s-page>
  );
}
