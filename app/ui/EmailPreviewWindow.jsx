import LegacyButton from './LegacyButton.jsx';

// The "check the email, then send it" window: who it goes to, the subject, the email itself, Send and Cancel.
export default function EmailPreviewWindow({ label, preview, busy, sending, error, children, onSend, onClose }) {
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(17,24,39,.5)', overflowY: 'auto', padding: '24px 12px' }} role="dialog" aria-modal="true" aria-label={label}>
      <div style={{ maxWidth: 720, margin: '0 auto', background: '#fff', borderRadius: 8, padding: 16 }}>
        <div style={{ fontSize: 13, marginBottom: 8 }}><div>To: <b>{preview.to ?? 'no email address'}</b></div><div>Subject: <b>{preview.subject}</b></div></div>
        {children}
        {error && <s-banner tone="critical">{error}</s-banner>}
        <iframe title="Email preview" sandbox="" srcDoc={preview.html} style={{ width: '100%', height: '60vh', border: '1px solid #dde3e8' }} />
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', paddingTop: 12 }}>
          <LegacyButton tone="navy" disabled={busy || !preview.to || undefined} loading={sending || undefined} onClick={onSend}>Send Email to Customer</LegacyButton>
          <LegacyButton tone="grey" disabled={busy || undefined} onClick={onClose}>Cancel</LegacyButton>
        </div>
      </div>
    </div>
  );
}
