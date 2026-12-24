import PhotoPicker from './PhotoPicker.jsx';
import { TOPICS } from './support';

// The "What is it about?" choice and the photo input of a ticket logged by hand. For damage, a replacement or a missing or wrong item the photos are required.
export const needsPhotos = (topic) => Boolean(TOPICS.find((t) => t.value === topic)?.photos);

export default function TicketTopicPhotos({ topic, onTopic, files, onFiles }) {
  const required = needsPhotos(topic);
  return (
    <>
      <s-select label="What is it about? *" value={topic} onChange={(e) => onTopic(e.currentTarget.value)} onInput={(e) => onTopic(e.currentTarget.value)}>
        <s-option value="">Choose</s-option>
        {TOPICS.map((t) => <s-option key={t.value} value={t.value}>{t.label}{t.photos ? ' (photos needed)' : ''}</s-option>)}
      </s-select>
      <PhotoPicker files={files} onChange={onFiles} required={required} label={required ? 'Photos' : 'Photos (optional)'} />
    </>
  );
}
