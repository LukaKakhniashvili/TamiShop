import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api, { errorText } from '../api/axios';
import { CustomerPicker, TAG_COLORS, Tag, personName } from '../components/crm';
import Icon from '../components/Icon';
import LoadError from '../components/LoadError';
import { DataTable, PageHead } from '../components/list';
import Overlay from '../components/Overlay';
import { Alert, Field, Loader, Submit, Tabs } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useConfirmAction, useToast } from '../context/UIContext';
import { useList } from '../hooks/useList';
import { useRequest } from '../hooks/useRequest';
import { useSubmit } from '../hooks/useSubmit';
import { longDateTime, shortDate } from '../utils/date';
import { bilingual, localized, tr } from '../utils/i18n';
import { BilingualField, Toggle } from './fields';

const Empty = ({ span, children }) => <tr><td colSpan={span} className="empty">{children}</td></tr>;
const useRemove = (reload) => {
  const confirmAction = useConfirmAction();
  const toast = useToast();
  return async (url, name) => {
    const done = await confirmAction(() => api.delete(url), { title: tr('წაშლა', 'Delete'), message: tr(`ნამდვილად გსურთ „${name}"-ის წაშლა?`, `Delete "${name}"?`), confirmText: tr('წაშლა', 'Delete') });
    if (!done) return;
    toast({ title: tr('წაიშალა', 'Deleted'), description: name });
    reload();
  };
};

const TagForm = ({ initial, onClose, onSaved }) => {
  const [form, setForm] = useState({ name: '', nameEn: '', description: '', color: 'gray', isActive: true, ...initial });
  const patch = (changes) => setForm((f) => ({ ...f, ...changes }));
  const { error, busy, submit } = useSubmit(async () => {
    await (form._id ? api.put(`/crm-tag-update/${form._id}`, form) : api.post('/crm-tag-create', form));
    onSaved();
  });
  return (
    <Overlay open side="center" onClose={onClose} title={form._id ? tr('ჭდის რედაქტირება', 'Edit tag') : tr('ახალი ჭდე', 'New tag')}>
      <form className="form-stack" onSubmit={submit}>
        <Alert>{error}</Alert>
        <BilingualField label={tr('დასახელება', 'Name')} name="name" form={form} onChange={patch} required maxLength={60} />
        <Field label={tr('აღწერა', 'Description')}><input className="input" value={form.description} maxLength={300} onChange={(e) => patch({ description: e.target.value })} /></Field>
        <Field label={tr('ფერი', 'Colour')}><select className="select" value={form.color} onChange={(e) => patch({ color: e.target.value })}>{Object.entries(TAG_COLORS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <div><Tag tag={{ ...form, name: form.name || tr('ნიმუში', 'Example') }} /></div>
        <Toggle checked={form.isActive} onChange={(isActive) => patch({ isActive })}>{tr('აქტიური', 'Active')}</Toggle>
        <div className="form-actions"><Submit loading={busy} className="btn-primary">{tr('შენახვა', 'Save')}</Submit><button type="button" className="btn" onClick={onClose}>{tr('გაუქმება', 'Cancel')}</button></div>
      </form>
    </Overlay>
  );
};
const Tags = () => {
  const { can } = useAuth();
  const { data, error, reload } = useRequest((signal) => api.get('/crm-tag-list', { signal }).then((r) => r.data.items), 'tags', { keep: true });
  const [edit, setEdit] = useState(null);
  const remove = useRemove(reload);
  if (error) return <LoadError error={error} reload={reload} />;
  if (!data) return <Loader />;
  const manage = can('crm.tags.manage');
  return (
    <>
      <div className="form-actions export-row">{manage && <button type="button" className="btn btn-primary" onClick={() => setEdit({})}><Icon name="plus" size={18} /> {tr('ჭდის დამატება', 'Add tag')}</button>}</div>
      <div className="table-wrap"><table className="table">
        <thead><tr><th>{tr('ჭდე', 'Tag')}</th><th>{tr('აღწერა', 'Description')}</th><th>{tr('კლიენტები', 'Customers')}</th><th>{tr('სტატუსი', 'Status')}</th>{manage && <th className="right">{tr('მოქმედება', 'Actions')}</th>}</tr></thead>
        <tbody>
          {data.map((t) => (
            <tr key={t._id}>
              <td><Tag tag={t} /></td><td>{t.description || '-'}</td>
              <td>{can('customers.view') ? <Link className="link" to={`/customers?tag=${t._id}`}>{t.customers}</Link> : t.customers}</td>
              <td><span className={`pill ${t.isActive ? 'pill-success' : 'pill-neutral'}`}>{t.isActive ? tr('აქტიური', 'Active') : tr('გამორთული', 'Inactive')}</span></td>
              {manage && <td><div className="row-actions"><button type="button" className="icon-btn" onClick={() => setEdit(t)} aria-label={`${t.name} - ${tr('რედაქტირება', 'edit')}`}><Icon name="edit" size={17} /></button><button type="button" className="icon-btn danger" onClick={() => remove(`/crm-tag-delete/${t._id}`, t.name)} aria-label={`${t.name} - ${tr('წაშლა', 'delete')}`}><Icon name="trash" size={17} /></button></div></td>}
            </tr>
          ))}
          {!data.length && <Empty span={manage ? 5 : 4}>{tr('ჭდე ჯერ არ არის', 'No tags yet')}</Empty>}
        </tbody>
      </table></div>
      {edit && <TagForm initial={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
    </>
  );
};

const OPS = bilingual({ gte: ['მინიმუმ', 'at least'], lte: ['მაქსიმუმ', 'at most'], eq: ['უდრის', 'equals'], in: ['ერთ-ერთი', 'is any of'], not_in: ['არცერთი', 'is none of'], after: ['ამ დღიდან', 'on or after'], before: ['ამ დღემდე', 'before'] });
const LIST_TYPES = ['category', 'brand', 'tag', 'consent', 'text'];
const RuleRow = ({ rule, options, onChange, onRemove }) => {
  const field = options.fields.find((f) => f.key === rule.field);
  const values = options.values[field.type === 'text' ? field.key : field.type] || [];
  const pick = (key) => { const next = options.fields.find((f) => f.key === key); onChange({ field: key, op: next.ops[0], value: LIST_TYPES.includes(next.type) ? [] : next.type === 'status' ? 'active' : '' }); };
  return (
    <div className="rule-row">
      <select className="select input-sm" value={rule.field} onChange={(e) => pick(e.target.value)} aria-label={tr('პირობა', 'Condition')}>{options.fields.map((f) => <option key={f.key} value={f.key}>{tr(f.ka, f.en)}</option>)}</select>
      <select className="select input-sm" value={rule.op} onChange={(e) => onChange({ ...rule, op: e.target.value })} aria-label={tr('შედარება', 'Comparison')}>{field.ops.map((o) => <option key={o} value={o}>{OPS[o]}</option>)}</select>
      {field.type === 'number' ? <input className="input input-sm" type="number" min="0" step="any" required value={rule.value} onChange={(e) => onChange({ ...rule, value: e.target.value })} aria-label={tr('მნიშვნელობა', 'Value')} />
        : field.type === 'date' ? <input className="input input-sm" type="date" required value={rule.value} onChange={(e) => onChange({ ...rule, value: e.target.value })} aria-label={tr('თარიღი', 'Date')} />
          : field.type === 'status' ? <select className="select input-sm" value={rule.value} onChange={(e) => onChange({ ...rule, value: e.target.value })} aria-label={tr('სტატუსი', 'Status')}>{values.map((v) => <option key={v.value} value={v.value}>{tr(v.ka, v.en)}</option>)}</select>
            : <select multiple required className="select input-sm" value={[].concat(rule.value)} onChange={(e) => onChange({ ...rule, value: [...e.target.selectedOptions].map((o) => o.value) })} aria-label={tr('მნიშვნელობები (Ctrl - რამდენიმე)', 'Values (Ctrl for several)')}>{values.map((v) => <option key={v.value} value={v.value}>{tr(v.ka, v.en)}</option>)}</select>}
      <button type="button" className="icon-btn danger" onClick={onRemove} aria-label={tr('პირობის წაშლა', 'Remove condition')}><Icon name="trash" size={16} /></button>
    </div>
  );
};
const SegmentForm = ({ initial, options, onClose, onSaved }) => {
  const [form, setForm] = useState({ name: '', nameEn: '', description: '', descriptionEn: '', kind: 'dynamic', match: 'all', isActive: true, members: [], ...initial, rules: initial.rules?.length ? initial.rules : [{ field: 'orderCount', op: 'gte', value: 1 }] });
  const [preview, setPreview] = useState(null);
  const patch = (changes) => { setForm((f) => ({ ...f, ...changes })); if (!('name' in changes)) setPreview(null); };
  const body = () => ({ ...form, members: form.members.map((m) => m._id) });
  const save = useSubmit(async () => {
    await (form._id ? api.put(`/crm-segment-update/${form._id}`, body()) : api.post('/crm-segment-create', body()));
    onSaved();
  });
  const look = useSubmit(async () => setPreview((await api.post('/crm-segment-preview', body())).data));
  return (
    <form className="card card-pad form-stack" onSubmit={save.submit}>
      <h2 className="card-title">{form._id ? tr('სეგმენტის რედაქტირება', 'Edit segment') : tr('ახალი სეგმენტი', 'New segment')}</h2>
      <Alert>{save.error || look.error}</Alert>
      <BilingualField label={tr('დასახელება', 'Name')} name="name" form={form} onChange={patch} required maxLength={80} />
      <BilingualField label={tr('აღწერა', 'Description')} name="description" form={form} onChange={patch} maxLength={300} />
      <Field label={tr('ტიპი', 'Type')} hint={form.kind === 'dynamic' ? tr('კლიენტები პირობებით ავტომატურად ირჩევა', 'Customers are selected automatically by the conditions') : tr('სია მხოლოდ ხელით იცვლება', 'The list changes only by hand')}>
        <select className="select" value={form.kind} onChange={(e) => patch({ kind: e.target.value })}><option value="dynamic">{tr('პირობებით', 'By conditions')}</option><option value="manual">{tr('ხელით შერჩეული', 'Manual list')}</option></select>
      </Field>
      {form.kind === 'manual' ? <CustomerPicker label={tr('კლიენტები', 'Customers')} value={form.members} onChange={(members) => patch({ members })} /> : (
        <fieldset className="plain form-stack">
          <legend className="field-label">{tr('პირობები', 'Conditions')}</legend>
          <select className="select input-sm" value={form.match} onChange={(e) => patch({ match: e.target.value })} aria-label={tr('პირობების კავშირი', 'How conditions combine')}><option value="all">{tr('სრულდება ყველა პირობა (და)', 'All conditions match (AND)')}</option><option value="any">{tr('სრულდება ერთი მაინც (ან)', 'Any condition matches (OR)')}</option></select>
          {form.rules.map((rule, i) => <RuleRow key={i} rule={rule} options={options} onChange={(next) => patch({ rules: form.rules.map((r, n) => (n === i ? next : r)) })} onRemove={() => patch({ rules: form.rules.filter((_, n) => n !== i) })} />)}
          <div><button type="button" className="btn btn-sm" disabled={form.rules.length >= 10} onClick={() => patch({ rules: [...form.rules, { field: 'orderCount', op: 'gte', value: 1 }] })}><Icon name="plus" size={16} /> {tr('პირობის დამატება', 'Add condition')}</button></div>
        </fieldset>
      )}
      <Toggle checked={form.isActive} onChange={(isActive) => patch({ isActive })}>{tr('აქტიური', 'Active')}</Toggle>
      {preview && <Alert type="info"><span><strong>{tr(`შეესაბამება ${preview.count} კლიენტი`, `${preview.count} matching customer(s)`)}</strong>{preview.sample.length > 0 && <span className="block">{preview.sample.map(personName).join(', ')}{preview.count > preview.sample.length ? '...' : ''}</span>}</span></Alert>}
      <div className="form-actions">
        <Submit loading={save.busy} className="btn-primary">{tr('შენახვა', 'Save')}</Submit>
        <button type="button" className="btn" disabled={look.busy} onClick={look.submit}>{tr('გადახედვა', 'Preview')}</button>
        <button type="button" className="btn" onClick={onClose}>{tr('გაუქმება', 'Cancel')}</button>
      </div>
    </form>
  );
};
const Members = ({ segment, onClose }) => {
  const list = useList(`/crm-segment-customer-list/${segment._id}`, {});
  return (
    <Overlay open side="center" onClose={onClose} title={`${localized(segment, 'name')}${list.data ? ` (${list.data.total})` : ''}`}>
      <DataTable list={list} empty={tr('შესაბამისი კლიენტი არ არის', 'No matching customers')} columns={[{ label: tr('კლიენტი', 'Customer'), render: (u) => <strong>{personName(u)}</strong>, sub: (u) => u.email }, { label: tr('რეგისტრაცია', 'Registered'), render: (u) => shortDate(u.createdAt) }]} />
    </Overlay>
  );
};
const Segments = () => {
  const { can } = useAuth();
  const toast = useToast();
  const manage = can('crm.segments.manage');
  const { data, error, reload } = useRequest((signal) => api.get('/crm-segment-list', { params: { options: manage }, signal }).then((r) => r.data), 'segments', { keep: true });
  const [edit, setEdit] = useState(null);
  const [members, setMembers] = useState(null);
  const remove = useRemove(reload);
  if (error) return <LoadError error={error} reload={reload} />;
  if (!data) return <Loader />;
  const run = async (action) => { try { await action(); } catch (err) { toast({ type: 'error', title: tr('ვერ შესრულდა', 'Action failed'), description: errorText(err) }); } };
  if (edit) return <SegmentForm initial={edit} options={data} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); toast({ title: tr('შენახულია', 'Saved') }); }} />;
  return (
    <>
      <div className="form-actions export-row">{manage && <button type="button" className="btn btn-primary" onClick={() => setEdit({})}><Icon name="plus" size={18} /> {tr('სეგმენტის დამატება', 'Add segment')}</button>}</div>
      <div className="table-wrap"><table className="table">
        <thead><tr><th>{tr('სეგმენტი', 'Segment')}</th><th>{tr('ტიპი', 'Type')}</th><th>{tr('კლიენტები', 'Customers')}</th><th>{tr('სტატუსი', 'Status')}</th><th className="right">{tr('მოქმედება', 'Actions')}</th></tr></thead>
        <tbody>
          {data.items.map((s) => (
            <tr key={s._id}>
              <td><strong>{localized(s, 'name')}</strong>{s.description && <span className="sub">{localized(s, 'description')}</span>}</td>
              <td>{s.kind === 'manual' ? tr('ხელით', 'Manual') : tr('პირობებით', 'By conditions')}</td>
              <td>{can('customers.view') ? <button type="button" className="link" onClick={() => setMembers(s)}>{s.count ?? '-'}</button> : s.count ?? '-'}<span className="sub">{s.countedAt ? longDateTime(s.countedAt) : tr('ჯერ არ დათვლილა', 'Not counted yet')}</span></td>
              <td><span className={`pill ${s.isActive ? 'pill-success' : 'pill-neutral'}`}>{s.isActive ? tr('აქტიური', 'Active') : tr('გამორთული', 'Inactive')}</span></td>
              <td><div className="row-actions">
                <button type="button" className="icon-btn" title={tr('თავიდან დათვლა', 'Recalculate')} aria-label={`${s.name} - ${tr('თავიდან დათვლა', 'recalculate')}`} onClick={() => run(async () => { await api.post(`/crm-segment-recalculate/${s._id}`); reload(); })}><Icon name="refresh" size={17} /></button>
                {manage && <><button type="button" className="icon-btn" aria-label={`${s.name} - ${tr('რედაქტირება', 'edit')}`} onClick={() => run(async () => setEdit((await api.get(`/crm-segment-details/${s._id}`)).data))}><Icon name="edit" size={17} /></button><button type="button" className="icon-btn danger" aria-label={`${s.name} - ${tr('წაშლა', 'delete')}`} onClick={() => remove(`/crm-segment-delete/${s._id}`, s.name)}><Icon name="trash" size={17} /></button></>}
              </div></td>
            </tr>
          ))}
          {!data.items.length && <Empty span={5}>{tr('სეგმენტი ჯერ არ არის', 'No segments yet')}</Empty>}
        </tbody>
      </table></div>
      {members && <Members segment={members} onClose={() => setMembers(null)} />}
    </>
  );
};

const Crm = () => {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'tags' ? 'tags' : 'segments';
  return (
    <div>
      <PageHead title={tr('სეგმენტები და ჭდეები', 'Segments and tags')} text={tr('კლიენტების დაჯგუფება. კლიენტს არცერთი არ უჩანს', 'Customer groups. Customers never see them')} />
      <div className="page-tabs"><Tabs active={tab} onChange={(id) => setParams(id === 'segments' ? {} : { tab: id }, { replace: true })} tabs={[{ id: 'segments', label: tr('სეგმენტები', 'Segments') }, { id: 'tags', label: tr('ჭდეები', 'Tags') }]} /></div>
      {tab === 'tags' ? <Tags /> : <Segments />}
    </div>
  );
};
export default Crm;
