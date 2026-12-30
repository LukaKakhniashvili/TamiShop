import { useState } from 'react';
import api, { errorText } from '../api/axios';
import Icon from '../components/Icon';
import { Alert, Field, Loader, Submit, Tabs } from '../components/ui';
import { INFO_PAGES } from '../constants';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/UIContext';
import { useRequest } from '../hooks/useRequest';
import LoadError from '../components/LoadError';
import { isMissing } from '../utils/translation';
import { BilingualField, BilingualRichText, RowsEditor, Toggle } from './fields';

const CONTACT = { phone: 'ტელეფონი', email: 'ელ. ფოსტა', address: 'მისამართი', workingHours: 'სამუშაო საათები', mapUrl: 'რუკის ბმული' };
const SOCIAL = { facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', linkedin: 'LinkedIn' };
const BILINGUAL = ['address', 'workingHours'];
const NEW_METHOD = { id: '', label: '', labelEn: '', cost: 0, freeFrom: '', minDays: 1, maxDays: 1, estimate: '', estimateEn: '', coverage: '', coverageEn: '', isActive: true };

const DeliveryMethods = ({ methods, onChange }) => {
  const update = (index, patch) => onChange(methods.map((m, i) => (i === index ? { ...m, ...patch } : m)));
  const input = (m, i, name, label, props = {}) => (
    <Field label={label}>
      <input className="input input-sm" value={m[name] ?? ''} onChange={(e) => update(i, { [name]: e.target.value })} {...props} />
    </Field>
  );
  const number = { type: 'number', min: 0, step: '0.01' };
  return (
    <div className="form-stack">
      {methods.map((m, i) => (
        <fieldset className="card card-pad form-stack" key={i}>
          <BilingualField label="დასახელება" name="label" form={m} onChange={(patch) => update(i, patch)} required />
          <div className="form-grid">
            {input(m, i, 'id', 'კოდი (ლათინური)', { required: true, pattern: '[a-z0-9_\\-]{2,30}' })}
            {input(m, i, 'cost', 'ფასი (₾)', number)}
            {input(m, i, 'freeFrom', 'უფასოა თანხიდან (₾)', number)}
          </div>
          <BilingualField label="ვადა, მაგ. 2–6 სამუშაო დღე" name="estimate" form={m} onChange={(patch) => update(i, patch)} />
          <BilingualField label="დაფარვა" name="coverage" form={m} onChange={(patch) => update(i, patch)} />
          <div className="form-actions">
            <Toggle checked={m.isActive !== false} onChange={(v) => update(i, { isActive: v })}>აქტიური</Toggle>
            {methods.length > 1 && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(methods.filter((_, n) => n !== i))}>
                <Icon name="trash" size={16} /> წაშლა
              </button>
            )}
          </div>
        </fieldset>
      ))}
      <button type="button" className="btn btn-sm" onClick={() => onChange([...methods, NEW_METHOD])}>
        <Icon name="plus" size={16} /> მეთოდის დამატება
      </button>
    </div>
  );
};

const SettingsForm = ({ initial, readOnly }) => {
  const toast = useToast();
  const [form, setForm] = useState(initial);
  const [tab, setTab] = useState('contact');
  const [page, setPage] = useState('about');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const setPageText = (key, value) => setForm((f) => ({ ...f, pages: { ...f.pages, [key]: value } }));
  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const { contact, social, topBarText, topBarTextEn, pages, faq, deliveryMethods } = form;
      const { data } = await api.put('/store-settings-update', { contact, social, topBarText, topBarTextEn, pages, faq, deliveryMethods });
      setForm(data);
      toast({ title: 'პარამეტრები შენახულია' });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  };
  const group = (key, labels) =>
    Object.entries(labels).filter(([name]) => !BILINGUAL.includes(name)).map(([name, label]) => (
      <Field key={name} label={label}>
        <input className="input" value={form[key]?.[name] || ''} onChange={(e) => set(key, { ...form[key], [name]: e.target.value })} />
      </Field>
    ));
  return (
    <form className="form-stack" onSubmit={submit}>
      {readOnly && <Alert type="info">პარამეტრების შეცვლის უფლება არ გაქვთ.</Alert>}
      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'contact', label: 'კონტაქტი' },
          { id: 'delivery', label: 'მიწოდება' },
          { id: 'pages', label: 'გვერდები' },
          { id: 'faq', label: 'კითხვები' },
        ]}
      />
      <Alert>{error}</Alert>
      <fieldset disabled={readOnly} className="form-stack">
        {tab === 'contact' && (
          <section className="card card-pad form-stack">
            <p className="muted">ცარიელი ველი საიტზე არ ჩანს.</p>
            <BilingualField label="ზედა ზოლის ტექსტი" name="topBarText" form={form} onChange={(patch) => setForm((f) => ({ ...f, ...patch }))} maxLength={200} />
            <div className="form-grid">{group('contact', CONTACT)}</div>
            {BILINGUAL.map((name) => (
              <BilingualField key={name} label={CONTACT[name]} name={name} form={form.contact || {}} onChange={(patch) => set('contact', { ...form.contact, ...patch })} />
            ))}
            <div className="form-grid">{group('social', SOCIAL)}</div>
          </section>
        )}
        {tab === 'delivery' && <DeliveryMethods methods={form.deliveryMethods} onChange={(v) => set('deliveryMethods', v)} />}
        {tab === 'pages' && (
          <section className="card card-pad form-stack">
            <Field label="გვერდი">
              <select className="select" value={page} onChange={(e) => setPage(e.target.value)}>
                {Object.entries(INFO_PAGES).map(([key, p]) => (
                  <option key={key} value={key}>
                    {p} {!form.pages?.[key] ? '(ცარიელი)' : isMissing(form.pages[key], form.pages[`${key}En`]) ? '(EN აკლია)' : ''}
                  </option>
                ))}
              </select>
            </Field>
            {!readOnly && <BilingualRichText key={page} value={form.pages?.[page]} valueEn={form.pages?.[`${page}En`]} onChange={(v) => setPageText(page, v)} onChangeEn={(v) => setPageText(`${page}En`, v)} />}
          </section>
        )}
        {tab === 'faq' && (
          <section className="card card-pad">
            <RowsEditor rows={form.faq || []} onChange={(v) => set('faq', v)} addLabel="კითხვის დამატება" cols={2} columns={[{ key: 'question', placeholder: 'კითხვა (KA)' }, { key: 'answer', placeholder: 'პასუხი (KA)', multiline: true }, { key: 'questionEn', placeholder: 'კითხვა (EN)' }, { key: 'answerEn', placeholder: 'პასუხი (EN)', multiline: true }]} />
          </section>
        )}
        {!readOnly && (
          <div className="form-actions">
            <Submit loading={saving}>ყველა ცვლილების შენახვა</Submit>
          </div>
        )}
      </fieldset>
    </form>
  );
};

const AdminSettings = () => {
  const { can } = useAuth();
  const { data, error, reload } = useRequest((signal) => api.get('/store-settings-full', { signal }).then((r) => r.data));
  if (error) return <LoadError error={error} reload={reload} />;
  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>მაღაზიის პარამეტრები</h1>
          <p>კონტაქტი, მიწოდება, პოლიტიკა და ხშირი კითხვები</p>
        </div>
      </div>
      {data ? <SettingsForm initial={data} readOnly={!can('settings.update')} /> : <Loader />}
    </div>
  );
};
export default AdminSettings;
