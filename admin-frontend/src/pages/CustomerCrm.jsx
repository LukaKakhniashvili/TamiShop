import { useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorText } from '../api/axios';
import { money, number } from '../components/charts';
import { Tag } from '../components/crm';
import { Row, Section } from '../components/list';
import { Alert, Loader } from '../components/ui';
import { refundStatusLabels, returnStatusLabels } from '../constants';
import { useAuth } from '../context/AuthContext';
import { useConfirmAction, useToast } from '../context/UIContext';
import { useRequest } from '../hooks/useRequest';
import { useSubmit } from '../hooks/useSubmit';
import { longDateTime, shortDate } from '../utils/date';
import { localized, tr } from '../utils/i18n';
import { CONSENT_LABELS, DELIVERY_STATUS } from './marketingText';

const Notes = ({ id }) => {
  const { can } = useAuth();
  const confirmAction = useConfirmAction();
  const [archived, setArchived] = useState(false);
  const [text, setText] = useState('');
  const [edit, setEdit] = useState(null);
  const { data, error, reload } = useRequest((signal) => api.get(`/crm-note-list/${id}`, { params: { archived }, signal }).then((r) => r.data.items), `${id}:${archived}`, { keep: true });
  const add = useSubmit(async () => { await api.post(`/crm-note-create/${id}`, { text }); setText(''); reload(); });
  const save = useSubmit(async () => { await api.put(`/crm-note-update/${edit._id}`, { text: edit.text }); setEdit(null); reload(); });
  const remove = async (n) => { if (await confirmAction(() => api.delete(`/crm-note-delete/${n._id}`), { title: tr('შენიშვნის არქივში გადატანა', 'Archive the note'), message: tr('შენიშვნა სიიდან გაქრება და არქივში დარჩება.', 'The note leaves the list and stays in the archive.'), confirmText: tr('არქივში გადატანა', 'Archive') })) reload(); };
  return (
    <Section icon="edit" title={tr('შიდა შენიშვნები', 'Internal notes')} action={<button type="button" className="link" aria-pressed={archived} onClick={() => setArchived((v) => !v)}>{archived ? tr('მოქმედი', 'Current') : tr('არქივი', 'Archive')}</button>}>
      <Alert>{error ? errorText(error) : add.error || save.error}</Alert>
      {data?.length > 0 && (
        <ul className="notes">{data.map((n) => (
          <li key={n._id} className="internal">
            {edit?._id === n._id ? <form className="form-stack" onSubmit={save.submit}><textarea className="textarea" rows={3} maxLength={2000} value={edit.text} onChange={(e) => setEdit({ ...edit, text: e.target.value })} aria-label={tr('შენიშვნის ტექსტი', 'Note text')} /><div className="form-actions"><button type="submit" className="btn btn-sm btn-primary" disabled={save.busy || !edit.text.trim()}>{tr('შენახვა', 'Save')}</button><button type="button" className="btn btn-sm" onClick={() => setEdit(null)}>{tr('გაუქმება', 'Cancel')}</button></div></form> : <p>{n.text}</p>}
            <span>{n.author.name} · {longDateTime(n.createdAt)}{n.editedAt && ` · ${tr('შესწორდა', 'edited')} ${longDateTime(n.editedAt)}`}</span>
            {n.history.length > 0 && <details><summary>{tr(`წინა ვერსიები (${n.history.length})`, `Earlier versions (${n.history.length})`)}</summary>{n.history.map((h, i) => <p key={i}>{h.text} <span className="muted">· {longDateTime(h.at)}</span></p>)}</details>}
            {!archived && !edit && <div className="form-actions">{n.mine && can('crm.notes.update') && <button type="button" className="link" onClick={() => setEdit(n)}>{tr('რედაქტირება', 'Edit')}</button>}{can('crm.notes.delete') && <button type="button" className="link" onClick={() => remove(n)}>{tr('არქივში', 'Archive')}</button>}</div>}
          </li>
        ))}</ul>
      )}
      {data && !data.length && <p className="muted">{archived ? tr('არქივი ცარიელია', 'The archive is empty') : tr('შენიშვნა ჯერ არ არის', 'No notes yet')}</p>}
      {!archived && can('crm.notes.create') && <form className="form-stack" onSubmit={add.submit}><textarea className="textarea" rows={2} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder={tr('ახალი შენიშვნა', 'New note')} aria-label={tr('ახალი შენიშვნა', 'New note')} /><div><button type="submit" className="btn btn-sm" disabled={add.busy || !text.trim()}>{tr('დამატება', 'Add')}</button></div></form>}
    </Section>
  );
};

const TagSection = ({ id, tags, onChange }) => {
  const { can } = useAuth();
  const toast = useToast();
  const assign = can('crm.tags.assign');
  const { data } = useRequest((signal) => api.get('/crm-tag-list', { signal }).then((r) => r.data.items, () => []), assign ? 'tags' : null);
  const save = async (body) => { try { onChange((await api.put(`/crm-tag-assign/${id}`, body)).data.tags); } catch (err) { toast({ type: 'error', title: tr('ვერ შესრულდა', 'Action failed'), description: errorText(err) }); } };
  const free = (data || []).filter((t) => t.isActive && !tags.some((x) => x._id === t._id));
  return (
    <Section icon="tag" title={tr('ჭდეები', 'Tags')}>
      <div className="tags">{tags.map((t) => <Tag key={t._id} tag={t} onRemove={assign ? () => save({ remove: [t._id] }) : undefined} />)}{!tags.length && <span className="muted">{tr('ჭდე მინიჭებული არ არის', 'No tags assigned')}</span>}</div>
      {assign && free.length > 0 && <select className="select input-sm" value="" onChange={(e) => save({ add: [e.target.value] })} aria-label={tr('ჭდის დამატება', 'Add a tag')}><option value="">{tr('ჭდის დამატება...', 'Add a tag...')}</option>{free.map((t) => <option key={t._id} value={t._id}>{localized(t, 'name')}</option>)}</select>}
    </Section>
  );
};

/** კლიენტის 360°: ბლოკი, რომლის უფლებაც თანამშრომელს არ აქვს, სერვერიდან null-ად მოდის და არ ჩანს */
const CustomerCrm = ({ id }) => {
  const { can } = useAuth();
  const { data: c, error, setData } = useRequest((signal) => api.get(`/crm-customer-details/${id}`, { signal }).then((r) => r.data), id);
  if (error) return <Alert>{errorText(error)}</Alert>;
  if (!c) return <Loader />;
  const m = c.metrics;
  const granted = Object.entries(c.consent).filter(([, v]) => v.granted);
  return (
    <>
      {can('orders.view') && (
        <Section icon="receipt" title={tr('შესყიდვები', 'Purchases')}>
          {m?.orders ? <dl className="summary-details">
            <Row label={tr('გადახდილი შეკვეთები', 'Paid orders')}>{m.orders}</Row>
            <Row label={tr('სულ დახარჯული', 'Total spent')}>{money(m.value)}</Row>
            <Row label={tr('საშუალო შეკვეთა', 'Average order')}>{money(m.average)}</Row>
            <Row label={tr('პირველი შესყიდვა', 'First purchase')}>{shortDate(m.first)}</Row>
            <Row label={tr('ბოლო შესყიდვა', 'Last purchase')}>{shortDate(m.last)}{m.inactive && <> <span className="pill pill-warning">{tr('არააქტიური', 'Inactive')}</span></>}</Row>
            {m.interval && <Row label={tr('საშუალო შუალედი', 'Average interval')}>{tr(`${number(Math.round(m.interval))} დღე`, `${number(Math.round(m.interval))} days`)}</Row>}
          </dl> : <p className="muted">{tr('გადახდილი შეკვეთა ჯერ არ არის', 'No paid orders yet')}</p>}
        </Section>
      )}
      <TagSection id={id} tags={c.tags} onChange={(tags) => setData({ ...c, tags })} />
      <Section icon="users" title={tr('სეგმენტები', 'Segments')}>{c.segments.length ? <div className="tags">{c.segments.map((s) => <span key={s._id} className="tag">{localized(s, 'name')}</span>)}</div> : <p className="muted">{tr('არცერთ სეგმენტს არ ეკუთვნის', 'Not in any segment')}</p>}</Section>
      <Section icon="mail" title={tr('მარკეტინგული თანხმობა', 'Marketing consent')}>
        <p>{granted.length ? granted.map(([k, v]) => `${CONSENT_LABELS[k]}${v.at ? ` (${shortDate(v.at)})` : ''}`).join(', ') : tr('კლიენტს თანხმობა არ მიუცია', 'The customer has not agreed to marketing')}</p>
        {c.consentHistory.length > 0 && <details><summary>{tr('ისტორია', 'History')}</summary><ul className="plain-list">{c.consentHistory.map((h, i) => <li key={i}><span>{CONSENT_LABELS[h.key || h.channel] || h.key || h.channel}: {h.granted ? tr('დათანხმდა', 'agreed') : tr('გააუქმა', 'withdrew')}</span><span className="muted">{longDateTime(h.at)}</span></li>)}</ul></details>}
      </Section>
      <Section icon="cart" title={tr('აქტივობა', 'Activity')}><dl className="summary-details"><Row label={tr('ბოლო აქტივობა', 'Last active')}>{c.lastActiveAt ? longDateTime(c.lastActiveAt) : tr('უცნობია', 'Unknown')}</Row><Row label={tr('კალათა', 'Cart')}>{c.cart.lines ? tr(`${c.cart.lines} პოზიცია`, `${c.cart.lines} item(s)`) : tr('ცარიელია', 'Empty')}</Row></dl></Section>
      {(c.returns?.length > 0 || c.refunds?.length > 0) && <Section icon="refresh" title={tr('დაბრუნებები', 'Returns and refunds')}><ul className="plain-list">
        {(c.returns || []).map((r) => <li key={r._id}><strong>{r.number}</strong><span>{returnStatusLabels[r.status]}</span><span className="muted">{shortDate(r.createdAt)}</span></li>)}
        {(c.refunds || []).map((r) => <li key={r._id}><strong>{r.number}</strong><span>{money(r.amount)} · {refundStatusLabels[r.status]}</span><span className="muted">{shortDate(r.createdAt)}</span></li>)}
      </ul></Section>}
      {c.offers && <Section icon="gift" title={tr('პირადი შეთავაზებები', 'Personal offers')} action={can('marketing.offers.manage') && <Link className="link" to={`/marketing?tab=offers&customer=${id}`}>{tr('ახალი', 'New')}</Link>}>{c.offers.length ? <ul className="plain-list">{c.offers.map((o) => <li key={o._id}><strong>{localized(o, 'title')}</strong><span>{o.isActive ? tr('აქტიური', 'Active') : tr('გამორთული', 'Inactive')}</span><span className="muted">{o.endsAt ? shortDate(o.endsAt) : tr('უვადო', 'No end date')}</span></li>)}</ul> : <p className="muted">{tr('შეთავაზება არ აქვს', 'No offers')}</p>}</Section>}
      {can('crm.notes.view') && <Notes id={id} />}
      {c.deliveries?.length > 0 && <Section icon="bell" title={tr('ბოლო შეტყობინებები', 'Recent messages')}><ul className="plain-list">{c.deliveries.map((d) => <li key={d._id}><strong>{tr(d.eventKa, d.eventEn)}</strong><span>{DELIVERY_STATUS[d.status] || d.status}</span><span className="muted">{longDateTime(d.createdAt)}</span></li>)}</ul></Section>}
    </>
  );
};
export default CustomerCrm;
