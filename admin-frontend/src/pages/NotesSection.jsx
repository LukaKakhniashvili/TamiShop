import { useState } from 'react';
import { Section } from '../components/list';
import { Alert } from '../components/ui';
import { useSubmit } from '../hooks/useSubmit';
import { longDateTime } from '../utils/date';
import { useTr } from '../utils/i18n';

/** შიდა და კლიენტისთვის ხილული შენიშვნები (შეკვეთა, დაბრუნება). onAdd({ text, visibility }) */
const NotesSection = ({ notes = [], canAdd, onAdd }) => {
  const { tr } = useTr();
  const [text, setText] = useState('');
  const [visibility, setVisibility] = useState('internal');
  const { error, busy, submit } = useSubmit(async () => {
    await onAdd({ text, visibility });
    setText('');
    setVisibility('internal');
  });
  if (!canAdd && !notes.length) return null;
  return (
    <Section icon="edit" title={tr('შენიშვნები', 'Notes')}>
      {notes.length > 0 && (
        <ul className="notes">
          {notes.map((n, i) => (
            <li key={n._id || i} className={n.visibility}>
              <p>{n.text}</p>
              <span>{n.staffName} · {longDateTime(n.at)} · {n.visibility === 'customer' ? tr('კლიენტი ხედავს', 'Visible to the customer') : tr('შიდა', 'Internal')}</span>
            </li>
          ))}
        </ul>
      )}
      {canAdd && (
        <form className="form-stack" onSubmit={submit}>
          <Alert>{error}</Alert>
          <textarea className="textarea" rows={2} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} aria-label={tr('ახალი შენიშვნა', 'New note')} placeholder={tr('ახალი შენიშვნა', 'New note')} />
          <div className="note-actions">
            <select className="select input-sm" value={visibility} onChange={(e) => setVisibility(e.target.value)} aria-label={tr('ვინ ხედავს', 'Who can see it')}>
              <option value="internal">{tr('მხოლოდ თანამშრომლები', 'Staff only')}</option>
              <option value="customer">{tr('კლიენტიც დაინახავს', 'Visible to the customer')}</option>
            </select>
            <button type="submit" className="btn btn-sm" disabled={busy || !text.trim()}>{tr('დამატება', 'Add')}</button>
          </div>
        </form>
      )}
    </Section>
  );
};
export default NotesSection;
