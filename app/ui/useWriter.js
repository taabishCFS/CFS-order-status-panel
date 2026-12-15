import { useEffect, useRef, useState } from 'react';
import { fetchStaffActor, resolveActor, verifiedActor } from '../../extensions/cfs-order-status/src/identity';
import { syncOrder } from './mirrorSync';
import { saveChange } from './writes';

const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

// Who is saving, and the save itself. Shared by every action on the Order Detail page.
// `write(build, actorOverride)` calls build(state, { actor, now, entryId }) and resolves true when the save went through.
export function useWriter({ orderId, detail, refresh, setNotice, afterSave, verified = null }) {
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  // undefined while checking, null when Shopify will not say who is signed in
  const [staff, setStaff] = useState(undefined);
  // Why the last write failed, for sections that show the reason beside their own button.
  const lastError = useRef(null);

  useEffect(() => { fetchStaffActor().then(setStaff); }, []);

  async function write(build, actorOverride = null, scope = undefined) {
    const say = (n) => setNotice(n && scope ? { ...n, scope } : n);
    setNotice(null);
    lastError.current = null;
    let actor;
    try {
      // Shopify's own sign-in first, then the staff member the backend verified, then the typed name (unverified).
      actor = actorOverride ?? resolveActor(staff ?? verifiedActor(verified), name);
    } catch (e) {
      lastError.current = e.message;
      say({ tone: 'warning', text: e.message });
      return false;
    }
    setSaving(true);
    const result = await saveChange(orderId, detail, (state) => build(state, { actor, now: new Date().toISOString(), entryId: newId() }));
    let ok = false;
    if (result.ok) {
      ok = true;
      void syncOrder(orderId);
      if (afterSave) await afterSave();
      await refresh();
    } else if (result.reason === 'stale') {
      lastError.current = 'Someone else changed this order. Refresh to see the latest before saving again.';
      say({ tone: 'warning', text: 'Someone else changed this order. Refresh to see the latest before saving again.', refresh: true });
    } else {
      lastError.current = result.message;
      say({ tone: 'critical', text: `Not saved: ${result.message}` });
    }
    setSaving(false);
    return ok;
  }

  const ready = staff !== undefined && !saving;
  return { staff, name, setName, saving, ready, write, lastError };
}
