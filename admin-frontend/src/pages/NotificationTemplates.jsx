import { useRef, useState } from 'react';
import api, { errorText } from '../api/axios';
import LoadError from '../components/LoadError';
import { PageHead, Section } from '../components/list';
import Overlay from '../components/Overlay';
import { Alert, Field, Loader } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useConfirmAction, useToast } from '../context/UIContext';
import { useRequest } from '../hooks/useRequest';
import { longDateTime } from '../utils/date';
import { bilingual, useTr } from '../utils/i18n';
import { Toggle } from './fields';

const CHANNELS = bilingual({ in_app: ['აპლიკაციაში', 'In-app'], email: ['ელ. ფოსტა', 'Email'], sms: ['SMS', 'SMS'] });
const FIELDS = ['subject', 'subjectEn', 'body', 'bodyEn'];

const TemplateEditor = ({ event, channel, onClose, onSaved }) => {
  const { tr, lang } = useTr();
  const { can } = useAuth();
  const toast = useToast();
  const confirmAction = useConfirmAction();
  const { data: t, error, reload, setData } = useRequest((signal) => api.get('/notification-template-details', { params: { event, channel }, signal }).then((r) => r.data), `${event}/${channel}`);
  const [form, setForm] = useState(null);
  const [preview, setPreview] = useState(null);
  const [problem, setProblem] = useState('');
  const focused = useRef(null);
  const values = form || t || {};
  const editable = can('notifications.templates.update');
  const patch = (changes) => { setForm({ ...values, ...changes }); setPreview(null); };
  /** ცვლადი ჩაისმება ბოლოს არჩეულ ველში, კურსორის ადგილას */
  const insert = (name) => {
    const { field, input } = focused.current || {};
    if (!field) return;
    const at = input.selectionStart ?? String(values[field] || '').length;
    patch({ [field]: `${String(values[field] || '').slice(0, at)}{{${name}}}${String(values[field] || '').slice(input.selectionEnd ?? at)}` });
  };
  const payload = () => ({ event, channel, version: t.version, isActive: values.isActive, ...Object.fromEntries(FIELDS.map((f) => [f, values[f]])) });
  const run = async (request, options, title) => {
    setProblem('');
    try {
      const response = await confirmAction(request, { lang, ...options });
      if (!response) return;
      setData(response.data);
      setForm(null);
      setPreview(null);
      toast({ title });
      onSaved();
    } catch (err) {
      setProblem(errorText(err));
    }
  };
  const show = async (language) => {
    setProblem('');
    try {
      setPreview({ language, ...(await api.post('/notification-template-preview', { ...payload(), language })).data });
    } catch (err) {
      setProblem(errorText(err));
    }
  };
  const input = (field, label, multiline) => {
    const Tag = multiline ? 'textarea' : 'input';
    return <Field label={label} key={field}><Tag className={multiline ? 'textarea' : 'input'} rows={multiline ? 6 : undefined} lang={field.endsWith('En') ? 'en' : 'ka'} value={values[field] || ''} onFocus={(e) => { focused.current = { field, input: e.target }; }} onChange={(e) => patch({ [field]: e.target.value })} /></Field>;
  };
  return (
    <Overlay
      open onClose={onClose} side="center" className="order-modal" title={t ? `${tr(t.eventKa, t.eventEn)} · ${CHANNELS[channel]}` : ''}
      footer={t && editable && (
        <div className="om-actions">
          <button type="button" className="btn" disabled={t.isDefault} onClick={() => run(() => api.post('/notification-template-reset', { event, channel, version: t.version }), { level: 'confirmation', danger: true, title: tr('საწყისი ტექსტის აღდგენა', 'Restore the default text'), confirmText: tr('აღდგენა', 'Restore'), message: tr('ახლანდელი ტექსტი ისტორიაში შეინახება.', 'The current text is kept in the history.') }, tr('აღდგა საწყისი ტექსტი', 'Default text restored'))}>{tr('საწყისი ტექსტი', 'Default text')}</button>
          <button type="button" className="btn btn-primary" disabled={!form} onClick={() => run(() => api.put('/notification-template-update', payload()), { level: 'none' }, tr('შაბლონი შენახულია', 'Template saved'))}>{tr('შენახვა', 'Save')}</button>
        </div>
      )}
    >
      {error ? <Alert>{errorText(error)}</Alert> : !t ? <Loader /> : (
        <>
          <Alert>{problem}</Alert>
          {problem && <button type="button" className="link" onClick={() => { setForm(null); reload(); }}>{tr('ბოლო ვერსიის ჩატვირთვა', 'Load the latest version')}</button>}
          <fieldset className="plain form-stack" disabled={!editable}>
            <Toggle checked={values.isActive} onChange={(isActive) => patch({ isActive })}>{tr('იგზავნება', 'Enabled')}</Toggle>
            <div className="template-variables">
              <span className="field-label">{tr('ცვლადები', 'Placeholders')}</span>
              {t.placeholders.map((p) => <button key={p.name} type="button" className="btn btn-sm" title={tr(p.ka, p.en)} onMouseDown={(e) => e.preventDefault()} onClick={() => insert(p.name)}>{`{{${p.name}}}`}</button>)}
              <span className="field-hint">{tr('აირჩიეთ ველი და დააჭირეთ ცვლადს. სხვა ცვლადი ან კოდი არ მიიღება', 'Select a field, then a placeholder. Other placeholders and code are rejected')}</span>
            </div>
            <div className="bilingual">
              <div className="form-stack">{channel !== 'sms' && input('subject', `${tr('სათაური', 'Subject')} (KA)`)}{input('body', `${tr('ტექსტი', 'Text')} (KA)`, true)}</div>
              <div className="form-stack">{channel !== 'sms' && input('subjectEn', `${tr('სათაური', 'Subject')} (EN)`)}{input('bodyEn', `${tr('ტექსტი', 'Text')} (EN)`, true)}</div>
            </div>
            {channel === 'email' && <span className="field-hint">{tr('შეიძლება მარტივი HTML: აბზაცი, სია, ბმული. დანარჩენი ავტომატურად იშლება', 'Simple HTML is allowed: paragraphs, lists and links. Everything else is removed')}</span>}
          </fieldset>
          {editable && <div className="form-actions">
            <button type="button" className="btn btn-sm" onClick={() => show('ka')}>{tr('ნახვა ქართულად', 'Preview in Georgian')}</button>
            <button type="button" className="btn btn-sm" onClick={() => show('en')}>{tr('ნახვა ინგლისურად', 'Preview in English')}</button>
          </div>}
          {preview && (
            <Section icon="eye" title={`${tr('ნიმუში გამოგონილი მონაცემებით', 'Preview with sample data')} (${preview.language.toUpperCase()})`}>
              {preview.subject && <p><strong>{preview.subject}</strong></p>}
              {preview.html ? <iframe className="email-preview" title={tr('წერილის ნიმუში', 'Email preview')} sandbox="" srcDoc={preview.html} /> : <p className="template-text">{preview.body}</p>}
            </Section>
          )}
          {t.history?.length > 0 && (
            <Section icon="clock" title={tr('ცვლილებები', 'Changes')}>
              <ul className="plain-list">{t.history.map((h) => <li key={h.version}><strong>{h.version ? `${tr('ვერსია', 'Version')} ${h.version}` : tr('საწყისი', 'Default')}</strong><span className="muted">{tr('შეიცვალა', 'replaced')} {longDateTime(h.at)}{h.name && ` · ${h.name}`}</span>{editable && <button type="button" className="link" onClick={() => patch(Object.fromEntries(FIELDS.map((f) => [f, h[f]])))}>{tr('ტექსტის ჩასმა', 'Use this text')}</button>}</li>)}</ul>
            </Section>
          )}
        </>
      )}
    </Overlay>
  );
};

const NotificationTemplates = () => {
  const { tr } = useTr();
  const [editing, setEditing] = useState(null);
  const { data, error, reload } = useRequest((signal) => api.get('/notification-template-list', { signal }).then((r) => r.data), 'templates', { keep: true });
  if (error) return <LoadError error={error} reload={reload} />;
  return (
    <div>
      <PageHead title={tr('შეტყობინების შაბლონები', 'Notification templates')} text={tr('რას იღებს კლიენტი თითოეული მოვლენისას', 'What customers receive for each event')} />
      {data && !data.smsAvailable && <Alert type="info">{tr('SMS მომსახურება გამართული არ არის. SMS შაბლონი შეინახება, მაგრამ შეტყობინება არ გაიგზავნება.', 'No SMS provider is configured. SMS templates are saved but nothing is sent.')}</Alert>}
      {!data ? <Loader /> : (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>{tr('მოვლენა', 'Event')}</th><th>{tr('არხები', 'Channels')}</th></tr></thead>
              <tbody>
                {data.events.map((e) => (
                  <tr key={e.event}>
                    <td><strong>{tr(e.ka, e.en)}</strong><span className="sub">{e.category === 'essential' ? tr('ყოველთვის იგზავნება', 'Always sent') : tr('კლიენტს შეუძლია ელ. ფოსტის გამორთვა', 'Customers can turn the email off')}</span></td>
                    <td><div className="head-actions">{e.channels.map((c) => <button key={c.channel} type="button" className="btn btn-sm" aria-haspopup="dialog" onClick={() => setEditing({ event: e.event, channel: c.channel })}>{CHANNELS[c.channel]} {!c.isActive && <span className="pill no-dot pill-neutral">{tr('გამორთული', 'Off')}</span>}{c.version > 0 && <span className="pill no-dot pill-info">{tr('შეცვლილი', 'Edited')}</span>}</button>)}</div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <section className="card card-pad version-list">
            <h2 className="card-title">{tr('უსაფრთხოების წერილები', 'Security emails')}</h2>
            <p className="muted">{tr('ამ წერილების ტექსტი დაცულია და პანელიდან არ იცვლება.', 'These emails are protected and cannot be edited here.')}</p>
            <ul className="plain-list">{data.protected.map((p) => <li key={p.event}>{tr(p.ka, p.en)}</li>)}</ul>
          </section>
        </>
      )}
      {editing && <TemplateEditor {...editing} onClose={() => setEditing(null)} onSaved={reload} />}
    </div>
  );
};
export default NotificationTemplates;
