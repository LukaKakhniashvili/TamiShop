import { useState } from 'react';
import api, { errorText } from '../api/axios';
import Icon from '../components/Icon';
import { Alert, Loader, Pagination, Submit } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useConfirmAction, useToast } from '../context/UIContext';
import { useRequest } from '../hooks/useRequest';
import LoadError from '../components/LoadError';
import { isMissing } from '../utils/translation';
import { FormField, TranslationPill } from './fields';

/** თარგმანი ითვლება მხოლოდ შევსებულ ქართულ ტექსტებზე */
const translationStatus = (item, fields) => {
  const needed = fields.filter((f) => f.bilingual && isMissing(item[f.name], ''));
  const done = needed.filter((f) => !isMissing(item[f.name], item[`${f.name}En`])).length;
  return done === needed.length ? 'full' : done ? 'partial' : 'missing';
};

/** მოქმედების მდგომარეობა განრიგის მიხედვით */
const scheduleState = (item) => {
  if (!item.isActive) return ['გამორთული', 'pill-neutral'];
  if (item.startsAt && new Date(item.startsAt) > new Date()) return ['დაგეგმილი', 'pill-info'];
  if (item.endsAt && new Date(item.endsAt) < new Date()) return ['დასრულებული', 'pill-neutral'];
  return ['აქტიური', 'pill-success'];
};

/**
 * სტანდარტული სია + ფორმა ერთი რესურსისთვის (/api/<resource>-admin-list, -create, -update, -delete).
 * module — უფლებების მოდული: <module>.create, .update, .delete, .activate, .deactivate
 * fields: [{ name, label, type, required, hint, options, initial, bilingual }], columns: [{ label, render(item) }]
 */
const AdminCrud = ({ resource, module, title, text, nameOf, fields, columns, note }) => {
  const { can, hasAnyPermission } = useAuth();
  const toast = useToast();
  const confirmAction = useConfirmAction();
  const [page, setPage] = useState(1);
  const [form, setForm] = useState(null); // null — სია
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const { data, error: loadError, reload } = useRequest((signal) => api.get(`/${resource}-admin-list`, { params: { page }, signal }).then((r) => r.data), `${resource}:${page}`, { keep: true });
  if (loadError) return <LoadError error={loadError} reload={reload} />;

  const bilingual = fields.some((f) => f.bilingual);
  const allowed = (operation) => can(`${module}.${operation}`);
  const canOpen = hasAnyPermission(['update', 'activate', 'deactivate'].map((o) => `${module}.${o}`));
  // სტატუსს და დანარჩენ ველებს სხვადასხვა უფლება აქვს; რისი უფლებაც არ არის, არ იგზავნება
  const canEdit = (field) => (field.name !== 'isActive' ? allowed(form._id ? 'update' : 'create') : allowed(form._id && form.wasActive ? 'deactivate' : 'activate'));
  const open = (item) => {
    setError('');
    setForm(item ? { ...item, wasActive: item.isActive } : Object.fromEntries(fields.flatMap((f) => (f.bilingual ? [[f.name, ''], [`${f.name}En`, '']] : [[f.name, f.name === 'isActive' ? allowed('activate') : f.initial ?? (f.type === 'products' ? [] : '')]]))));
  };
  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = Object.fromEntries(fields.filter(canEdit).flatMap((f) => [[f.name, f.type === 'products' ? (form[f.name] || []).map((p) => p._id) : form[f.name]], ...(f.bilingual ? [[`${f.name}En`, form[`${f.name}En`] || '']] : [])]));
      await (form._id ? api.put(`/${resource}-update/${form._id}`, payload) : api.post(`/${resource}-create`, payload));
      toast({ title: 'შენახულია' });
      setForm(null);
      reload();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  };
  const remove = async (item) => {
    const done = await confirmAction(() => api.delete(`/${resource}-delete/${item._id}`), { title: `${title}: წაშლა`, message: `ნამდვილად გსურთ „${nameOf(item)}"-ის წაშლა? ეს მოქმედება შეუქცევადია.`, confirmText: 'წაშლა' });
    if (!done) return;
    toast({ title: 'წაიშალა', description: nameOf(item) });
    reload();
  };

  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>{title}</h1>
          <p>{text}</p>
        </div>
        {!form && allowed('create') && (
          <button type="button" className="btn btn-primary" onClick={() => open()}>
            <Icon name="plus" size={18} /> დამატება
          </button>
        )}
      </div>
      {note && !form && <Alert type="info">{note}</Alert>}
      {form ? (
        <form className="card card-pad form-stack" onSubmit={submit}>
          <Alert>{error}</Alert>
          {fields.map((f) => (
            <fieldset key={f.name} disabled={!canEdit(f)} className="plain">
              <FormField field={f} form={form} value={form[f.name]} onPatch={(patch) => setForm((prev) => ({ ...prev, ...patch }))} onChange={(v) => setForm((prev) => ({ ...prev, [f.name]: v }))} />
            </fieldset>
          ))}
          <div className="form-actions">
            <Submit loading={saving} className="btn-primary">შენახვა</Submit>
            <button type="button" className="btn" onClick={() => setForm(null)}>
              გაუქმება
            </button>
          </div>
        </form>
      ) : !data ? (
        <Loader />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>დასახელება</th>
                {columns.map((c) => (
                  <th key={c.label}>{c.label}</th>
                ))}
                {bilingual && <th>თარგმანი</th>}
                <th>სტატუსი</th>
                <th className="right">მოქმედება</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item) => {
                const [label, pill] = scheduleState(item);
                return (
                  <tr key={item._id}>
                    <td className="strong">{nameOf(item)}</td>
                    {columns.map((c) => (
                      <td key={c.label}>{c.render(item)}</td>
                    ))}
                    {bilingual && <td><TranslationPill item={{ translationStatus: translationStatus(item, fields) }} /></td>}
                    <td>
                      <span className={`pill ${pill}`}>{label}</span>
                    </td>
                    <td>
                      <div className="row-actions">
                        {canOpen && (
                          <button type="button" className="icon-btn" onClick={() => open(item)} aria-label={`${nameOf(item)} - რედაქტირება`}>
                            <Icon name="edit" size={17} />
                          </button>
                        )}
                        {allowed('delete') && (
                          <button type="button" className="icon-btn danger" onClick={() => remove(item)} aria-label={`${nameOf(item)} - წაშლა`}>
                            <Icon name="trash" size={17} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!data.items.length && (
                <tr>
                  <td colSpan={columns.length + 4} className="empty">
                    ჩანაწერი ჯერ არ არის
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {!form && data && <Pagination page={page} totalPages={data.pages} onChange={setPage} />}
    </div>
  );
};
export default AdminCrud;
