import { useState } from 'react';

// A titled container that folds away, like the legacy page's grouped boxes. The contents stay mounted while folded,
// so anything typed in them is kept.
export default function CollapsibleBox({ heading, defaultOpen = true, children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <s-section>
      <s-stack direction="block" gap="base">
        <s-clickable onClick={() => setOpen((v) => !v)} accessibilityLabel={`${open ? 'Hide' : 'Show'} ${heading}`}>
          <s-stack direction="inline" gap="base" alignItems="center" justifyContent="space-between">
            <s-heading>{heading}</s-heading>
            <s-text color="subdued">{open ? '▲ Hide' : '▼ Show'}</s-text>
          </s-stack>
        </s-clickable>
        <div style={{ display: open ? 'flex' : 'none', flexDirection: 'column', gap: 16 }}>{children}</div>
      </s-stack>
    </s-section>
  );
}
