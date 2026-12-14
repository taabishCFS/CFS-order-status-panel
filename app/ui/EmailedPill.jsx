// The old "Email?" pill under each item: has the customer been sent the delivery booking email for it.
export default function EmailedPill({ emailed }) {
  const colour = emailed ? { color: '#15803d', background: '#ecfdf3', borderColor: '#bbf7d0' } : { color: '#d92d20', background: '#fef3f2', borderColor: '#fecdca' };
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
      Email?
      <span style={{ ...colour, borderWidth: 1, borderStyle: 'solid', borderRadius: 12, padding: '0 10px', fontWeight: 700, lineHeight: '20px' }}>{emailed ? 'Yes' : 'No'}</span>
    </span>
  );
}
