import LegacyButton from './LegacyButton.jsx';
import { useState } from 'react';
import { INSTRUCTIONS_MAX, NOTE_MAX, applyInstructions, applyNote } from '../../extensions/cfs-order-status/src/detailState';

// Internal notes (kept in the history) and the order/delivery instructions text. No attachments.
// `part` shows only 'notes' or 'instructions' so the order page can put each where the legacy page has it; with no part both show.
export default function NotesSection({ detail, writer, part, slot, setNotice }) {
  const { ready, saving, write } = writer;
  // The save state is shared by every section of the order page, so only the button pressed here shows loading.
  const [mine, setMine] = useState(false);
  const track = (fn) => async (...args) => { setMine(true); try { await fn(...args); } finally { setMine(false); } };
  const [note, setNote] = useState('');
  const [instructions, setInstructions] = useState(detail.state.instructions?.text ?? '');

  const addNote = async () => {
    if (await write((state, meta) => applyNote(state, { text: note, ...meta }))) {
      setNotice?.({ tone: 'success', text: 'Note added.' });
      setNote('');
    }
  };
  const saveInstructions = async () => {
    if (await write((state, meta) => applyInstructions(state, { text: instructions, ...meta }))) setNotice?.({ tone: 'success', text: 'Instructions saved.' });
  };

  return (
    <s-section heading={part === 'notes' ? 'Internal notes' : part === 'instructions' ? 'Order / delivery instructions' : 'Notes and instructions'}>
      <s-stack direction="block" gap="base">
        {part !== 'instructions' && <>
        <s-text-area label="Internal note" rows={3} value={note} onInput={(e) => setNote(e.currentTarget.value)} />
        <s-text>{note.length} / {NOTE_MAX}</s-text>
        <LegacyButton tone="navy" disabled={!ready || !note.trim() || note.length > NOTE_MAX || undefined} loading={(saving && mine) || undefined} onClick={track(addNote)}>Add note</LegacyButton>
        </>}
        {!part && <s-divider />}
        {part !== 'notes' && <>
        <s-text-area label="Order / delivery instructions" rows={3} value={instructions} onInput={(e) => setInstructions(e.currentTarget.value)} />
        <s-text>{instructions.length} / {INSTRUCTIONS_MAX}</s-text>
        <LegacyButton tone="navy" disabled={!ready || instructions.length > INSTRUCTIONS_MAX || undefined} onClick={saveInstructions}>Save instructions</LegacyButton>
        </>}
        {slot}
      </s-stack>
    </s-section>
  );
}
