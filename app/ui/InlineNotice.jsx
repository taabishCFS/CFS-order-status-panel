// A message that belongs to one box of the order page: shown inside that box, under its buttons, not at the top of the page.
export default function InlineNotice({ notice, scope, onDismiss, onRefresh }) {
  if (!notice || notice.scope !== scope) return null;
  return (
    <s-banner tone={notice.tone} dismissible onDismiss={onDismiss}>
      {notice.text}
      {notice.link && <> <s-link href={notice.link.url} target="_blank">{notice.link.label}</s-link></>}
      {notice.refresh && <s-button slot="secondary-actions" onClick={onRefresh}>Refresh</s-button>}
    </s-banner>
  );
}
