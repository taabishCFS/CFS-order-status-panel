import { useCallback, useEffect, useState } from 'react';
import { loadReview, saveReview } from './orderReview';

// The legacy "Review Eligible" box: choose Yes once the order is delivered and the Trustpilot invitation for it is sent (Trustpilot then emails the customer).
// "Review Email Send?" shows whether it went. Choosing No clears the flag but never sends anything.
export default function ReviewSection({ id, verified, emails, setNotice, slot }) {
  const [review, setReview] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await loadReview(id);
    if (res.ok) setReview(res.data); else setError(res.message);
  }, [id]);
  useEffect(() => { load(); }, [load]);

  async function choose(value) {
    const eligible = value === 'Yes';
    if (review && eligible === review.eligible) return;
    setBusy(true);
    setError(null);
    const res = await saveReview(id, eligible);
    setBusy(false);
    if (!res.ok) { setError(res.message); return; }
    setReview(res.data.review);
    if (res.data.note) setNotice?.({ tone: 'warning', text: res.data.note });
    else if (eligible && res.data.review.requestSent) setNotice?.({ tone: 'success', text: 'Marked review eligible. The Trustpilot invitation is on its way: see the Emails list.' });
    await emails?.reload();
    setTimeout(() => emails?.reload(), 4000);
  }

  return (
    <s-section heading="Review Eligible">
      <s-stack direction="block" gap="small">
        {error && <s-banner tone="critical" dismissible onDismiss={() => setError(null)}>{error}</s-banner>}
        {!verified && <s-banner tone="warning">Changing this needs a verified Shopify staff sign-in.</s-banner>}
        <s-stack direction="inline" gap="base" alignItems="center">
          <s-select label="Review eligible" labelAccessibilityVisibility="exclusive" value={review?.eligible ? 'Yes' : 'No'} disabled={!verified || !review || busy || undefined} onChange={(e) => choose(e.currentTarget.value)}>
            <s-option value="No">No</s-option>
            <s-option value="Yes">Yes</s-option>
          </s-select>
          {busy && <s-spinner size="base" />}
        </s-stack>
        <s-text>Review Email Send?{' '}<strong>{review?.requestSent ? 'Yes' : 'No'}</strong>{review?.requestSent && review.sentAt ? ` (${new Date(review.sentAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })})` : ''}</s-text>
        <s-text color="subdued">Choosing Yes sends the Trustpilot invitation, once only.</s-text>
        {slot}
      </s-stack>
    </s-section>
  );
}
