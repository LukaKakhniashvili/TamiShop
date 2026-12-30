import { useState } from 'react';
import api, { errorText } from '../api/axios';
import Icon from '../components/Icon';
import { Alert, Loader, Pagination, Submit } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useConfirmAction, useToast } from '../context/UIContext';
import { useRequest } from '../hooks/useRequest';
import LoadError from '../components/LoadError';
import { useTr } from '../utils/i18n';
import { isMissing } from '../utils/translation';
import { FormField, TranslationPill } from './fields';

/** თარგმანი ითვლება მხოლოდ შევსებულ ქართულ ტექსტებზე */
const translationStatus = (item, fields) => {
  const needed = fields.filter((f) => f.bilingual && isMissing(item[f.name], ''));
  const done = needed.filter((f) => !isMissing(item[f.name], item[`${f.name}En`])).length;
  return done === needed.length ? 'full' : done ? 'partial' : 'missing';
};

/** მოქმედების მდგომარეობა განრიგის მიხედვით */
const scheduleState = (item, tr) => {
  if (!item.isActive) return [tr('გამორთული', 'Inactive'), 'pill-neutral'];
  if (item.startsAt && new Date(item.startsAt) > new Date()) return [tr('დაგეგმილი', 'Scheduled'), 'pill-info'];
  if (item.endsAt && new Date(item.endsAt) < new Date()) return [tr('დასრულებული', 'Ended'), 'pill-neutral'];
  return [tr('აქტიური', 'Active'), 'pill-success'];
};

/**
 * სტანდარტული სია + ფორმა ერთი რესურსისთვის (/api/<resource>-admin-list, -create, -update, -delete).
 * module — უფლებების მოდული: <module>.create, .update, .delete, .activate, .deactivate
 * fields: [{ name, label, type, required, hint, options, initial, bilingual, when(form), render({ form, value, onChange, onPatch }) }], columns: [{ label, render(item) }]
 * arrange(items) — რიგის შეცვლა ან გაფილტვრა ეკრანზე; toolbar — სიის ზემოთ; onSaved — ჩანაწერის შეცვლის შემდეგ
 */
const AdminCrud = ({ resource, module, title, text, nameOf, fields, columns, note, arrange = (items) => items, nameCell = nameOf, toolbar, onSaved }) => {
  const { can, hasAnyPermission } = useAuth();
  const toast = useToast();
  const { tr, lang } = useTr();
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
      const payload = Object.fromEntries(fields.filter((f) => canEdit(f) && (!f.when || f.when(form))).flatMap((f) => [[f.name, f.type === 'products' ? (form[f.name] || []).map((p) => p._id) : form[f.name]], ...(f.bilingual ? [[`${f.name}En`, form[`${f.name}En`] || '']] : [])]));
      await (form._id ? api.put(`/${resource}-update/${form._id}`, payload) : api.post(`/${resource}-create`, payload));
      toast({ title: tr('შენახულია', 'Saved') });
      setForm(null);
      reload();
      onSaved?.();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  };
  const remove = async (item) => {
    const done = await confirmAction(() => api.delete(`/${resource}-delete/${item._id}`), { lang, title: `${title}: ${tr('წაშლა', 'delete')}`, message: tr(`ნამდვილად გსურთ „${nameOf(item)}"-ის წაშლა? ეს მოქმედება შეუქცევადია.`, `Delete "${nameOf(item)}"? This cannot be undone.`), confirmText: tr('წაშლა', 'Delete') });
    if (!done) return;
    toast({ title: tr('წაიშალა', 'Deleted'), description: nameOf(item) });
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
            <Icon name="plus" size={18} /> {tr('დამატება', 'Add')}
          </button>
        )}
      </div>
      {note && !form && <Alert type="info">{note}</Alert>}
      {data?.migrated === false && !form && <Alert type="info">{tr('ჯერ მოქმედებს ძველი კონფიგურაცია. ჩანაწერების დასამატებლად საჭიროა მონაცემების მიგრაცია.', 'The previous configuration is still in effect. Records can be added after the data migration.')}</Alert>}
      {!form && data && toolbar}
      {form ? (
        <form className="card card-pad form-stack" onSubmit={submit}>
          <Alert>{error}</Alert>
          {fields.filter((f) => !f.when || f.when(form)).map((f) => (
            <fieldset key={f.name} disabled={!canEdit(f)} className="plain">
              <FormField field={f} form={form} value={form[f.name]} onPatch={(patch) => setForm((prev) => ({ ...prev, ...patch }))} onChange={(v) => setForm((prev) => ({ ...prev, [f.name]: v }))} />
            </fieldset>
          ))}
          <div className="form-actions">
            <Submit loading={saving} className="btn-primary">{tr('შენახვა', 'Save')}</Submit>
            <button type="button" className="btn" onClick={() => setForm(null)}>
              {tr('გაუქმება', 'Cancel')}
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
                <th>{tr('დასახელება', 'Name')}</th>
                {columns.map((c) => (
                  <th key={c.label}>{c.label}</th>
                ))}
                {bilingual && <th>{tr('თარგმანი', 'Translation')}</th>}
                <th>{tr('სტატუსი', 'Status')}</th>
                <th className="right">{tr('მოქმედება', 'Actions')}</th>
              </tr>
            </thead>
            <tbody>
              {arrange(data.items).map((item) => {
                const [label, pill] = scheduleState(item, tr);
                return (
                  <tr key={item._id}>
                    <td className="strong">{nameCell(item)}</td>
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
                          <button type="button" className="icon-btn" onClick={() => open(item)} aria-label={`${nameOf(item)} - ${tr('რედაქტირება', 'edit')}`}>
                            <Icon name="edit" size={17} />
                          </button>
                        )}
                        {allowed('delete') && (
                          <button type="button" className="icon-btn danger" onClick={() => remove(item)} aria-label={`${nameOf(item)} - ${tr('წაშლა', 'delete')}`}>
                            <Icon name="trash" size={17} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!arrange(data.items).length && (
                <tr>
                  <td colSpan={columns.length + 4} className="empty">
                    {data.items.length ? tr('ვერაფერი მოიძებნა', 'Nothing found') : tr('ჩანაწერი ჯერ არ არის', 'No records yet')}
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
