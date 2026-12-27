import { useState } from 'react';
import api, { errorText } from '../../api/axios';
import Icon from '../../components/Icon';
import { Alert, Loader, Pagination, Submit } from '../../components/ui';
import { useConfirm, useToast } from '../../context/UIContext';
import { useRequest } from '../../hooks/useRequest';
import LoadError from '../LoadError';
import { FormField } from './fields';

/** მოქმედების მდგომარეობა განრიგის მიხედვით */
const scheduleState = (item) => {
  if (!item.isActive) return ['გამორთული', 'pill-neutral'];
  if (item.startsAt && new Date(item.startsAt) > new Date()) return ['დაგეგმილი', 'pill-info'];
  if (item.endsAt && new Date(item.endsAt) < new Date()) return ['დასრულებული', 'pill-neutral'];
  return ['აქტიური', 'pill-success'];
};

/**
 * სტანდარტული სია + ფორმა ერთი რესურსისთვის (/api/<resource>-admin-list, -create, -update, -delete).
 * fields: [{ name, label, type, required, hint, options, initial }], columns: [{ label, render(item) }]
 */
const AdminCrud = ({ resource, title, text, nameOf, fields, columns, note }) => {
  const toast = useToast();
  const confirm = useConfirm();
  const [page, setPage] = useState(1);
  const [form, setForm] = useState(null); // null — სია
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const { data, error: loadError, reload } = useRequest((signal) => api.get(`/${resource}-admin-list`, { params: { page }, signal }).then((r) => r.data), `${resource}:${page}`, { keep: true });
  if (loadError) return <LoadError error={loadError} reload={reload} />;

  const open = (item) => {
    setError('');
    setForm(item || Object.fromEntries(fields.map((f) => [f.name, f.initial ?? (f.type === 'products' ? [] : '')])));
  };
  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = Object.fromEntries(fields.map((f) => [f.name, f.type === 'products' ? (form[f.name] || []).map((p) => p._id) : form[f.name]]));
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
    if (!(await confirm({ title: 'წაშლა', message: `ნამდვილად გსურთ „${nameOf(item)}"-ის წაშლა?` }))) return;
    try {
      await api.delete(`/${resource}-delete/${item._id}`);
      toast({ title: 'წაიშალა' });
      reload();
    } catch (err) {
      toast({ type: 'error', title: errorText(err) });
    }
  };

  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>{title}</h1>
          <p>{text}</p>
        </div>
        {!form && (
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
            <FormField key={f.name} field={f} value={form[f.name]} onChange={(v) => setForm((prev) => ({ ...prev, [f.name]: v }))} />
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
                    <td>
                      <span className={`pill ${pill}`}>{label}</span>
                    </td>
                    <td>
                      <div className="row-actions">
                        <button type="button" className="icon-btn" onClick={() => open(item)} aria-label={`${nameOf(item)} — რედაქტირება`}>
                          <Icon name="edit" size={17} />
                        </button>
                        <button type="button" className="icon-btn danger" onClick={() => remove(item)} aria-label={`${nameOf(item)} — წაშლა`}>
                          <Icon name="trash" size={17} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!data.items.length && (
                <tr>
                  <td colSpan={columns.length + 3} className="empty">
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
