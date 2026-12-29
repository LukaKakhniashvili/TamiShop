import { useEffect, useState } from 'react';
import api, { errorText } from '../api/axios';
import Icon from '../components/Icon';
import { inheritedFilters } from '../utils/categoryFilters';
import { CATEGORY_ICONS, categoryIcon } from '../utils/categoryIcon';
import { ImageField, RowsEditor, Toggle } from './fields';
import { useAuth } from '../context/AuthContext';
import { useConfirmAction, useToast } from '../context/UIContext';
import { Alert, Field, Loader, Tabs } from '../components/ui';

const emptyForm = { name: '', description: '', parentId: '', icon: '', image: '', isActive: true, isFeatured: false, filterConfiguration: [] };

/** ხე → ბრტყელი სია სიღრმით (მშობელს მოსდევს შვილები) */
const flatten = (all, parent = null, depth = 0) => {
  const ids = new Set(all.map((c) => c._id));
  return all.filter((c) => (ids.has(c.parentId) ? c.parentId : null) === parent).flatMap((c) => [{ ...c, depth }, ...flatten(all, c._id, depth + 1)]);
};

const AdminCategories = () => {
  const { can, hasAnyPermission } = useAuth();
  const canOrder = can('categories.update');
  const canOpen = hasAnyPermission(['categories.update', 'categories.activate', 'categories.deactivate']);
  const toast = useToast();
  const confirmAction = useConfirmAction();
  const [categories, setCategories] = useState([]);
  const [activeTab, setActiveTab] = useState('list'); // 'list' or 'form'
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [wasActive, setWasActive] = useState(false);
  // სტატუსს და დანარჩენ ველებს სხვადასხვა უფლება აქვს; რისი უფლებაც არ არის, არ იგზავნება
  const canFields = can(editingId ? 'categories.update' : 'categories.create');
  const canStatus = can(editingId && wasActive ? 'categories.deactivate' : 'categories.activate');
  const [error, setError] = useState('');

  const [draggedIndex, setDraggedIndex] = useState(null);
  const [overIndex, setOverIndex] = useState(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/category-admin-list', { params: { withStats: true } });
      setCategories(flatten(data));
    } catch (err) {
      toast({ type: 'error', title: 'კატეგორიების ჩატვირთვა ვერ მოხერხდა' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const resetForm = () => {
    setForm({ ...emptyForm, isActive: can('categories.activate') });
    setEditingId(null);
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    const { isActive, ...fields } = form;
    const payload = { ...(canFields ? fields : {}), ...(canStatus ? { isActive } : {}) };
    try {
      if (editingId) {
        await api.put(`/category-update/${editingId}`, payload);
        toast({ title: 'კატეგორია განახლდა', description: form.name });
      } else {
        await api.post('/category-create', payload);
        toast({ title: 'კატეგორია დაემატა', description: form.name });
      }
      resetForm();
      loadData();
      setActiveTab('list');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (category) => {
    setEditingId(category._id);
    setWasActive(category.isActive);
    setError('');
    setForm({ ...emptyForm, ...Object.fromEntries(Object.keys(emptyForm).map((k) => [k, category[k] ?? emptyForm[k]])) });
    setActiveTab('form');
  };

  const handleDelete = async (category) => {
    const done = await confirmAction(() => api.delete(`/category-delete/${category._id}`), {
      title: 'კატეგორიის წაშლა',
      message: `ნამდვილად გსურთ „${category.name}"-ის წაშლა? ეს მოქმედება შეუქცევადია.`,
      confirmText: 'წაშლა',
    });
    if (!done) return;
    toast({ title: 'კატეგორია წაიშალა', description: category.name });
    loadData();
  };

  // Drag and Drop handlers
  const handleDragStart = (e, index) => {
    setDraggedIndex(index);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e, index) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (overIndex !== index) setOverIndex(index);
  };

  const handleDrop = async (e, index) => {
    e.preventDefault();
    setOverIndex(null);
    if (draggedIndex === null || draggedIndex === index) return;
    const parentOf = (c) => c.parentId || null;
    if (parentOf(categories[draggedIndex]) !== parentOf(categories[index])) {
      setDraggedIndex(null);
      toast({ type: 'info', title: 'გადალაგება შეიძლება მხოლოდ ერთ დონეზე', description: 'მშობელი იცვლება რედაქტირებისას' });
      return;
    }

    const previous = categories;
    const reordered = [...categories];
    const [removed] = reordered.splice(draggedIndex, 1);
    reordered.splice(index, 0, removed);

    setCategories(flatten(reordered));
    setDraggedIndex(null);

    try {
      await api.put('/category-reorder', { ids: reordered.filter((c) => (c.parentId || null) === (removed.parentId || null)).map((c) => c._id) });
      toast({ title: 'თანმიმდევრობა შენახულია' });
    } catch (err) {
      setCategories(previous);
      toast({ type: 'error', title: 'თანმიმდევრობის შენახვა ვერ მოხერხდა' });
    }
  };

  const handleDragEnd = () => {
    setDraggedIndex(null);
    setOverIndex(null);
  };

  const parentFilters = inheritedFilters(categories, form.parentId);

  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>კატეგორიები</h1>
          <p>შექმენით და დაალაგეთ კატეგორიები</p>
        </div>
        {activeTab === 'list' && can('categories.create') && (
          <button className="btn btn-primary" onClick={() => { resetForm(); setActiveTab('form'); }}>
            <Icon name="plus" size={18} /> ახალი კატეგორია
          </button>
        )}
      </div>

      <Tabs
        active={activeTab}
        onChange={(t) => {
          if (t === 'list') resetForm();
          setActiveTab(t);
        }}
        tabs={[
          { id: 'list', label: 'სია', icon: 'grid', count: categories.length },
          ...(editingId || can('categories.create') ? [{ id: 'form', label: editingId ? 'რედაქტირება' : 'დამატება', icon: editingId ? 'edit' : 'plus' }] : []),
        ]}
      />

      {activeTab === 'list' ? (
        <div>
          {canOrder && (
            <div className="alert alert-info" style={{ marginBottom: 16 }}>
              <Icon name="drag" size={18} />
              <span>რიგითობის შესაცვლელად გადაათრიეთ ხაზი სასურველ ადგილას.</span>
            </div>
          )}
          {loading ? (
            <Loader />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: 44 }}><span className="sr-only">სურათი</span></th>
                    <th>სახელი</th>
                    <th>სლაგი</th>
                    <th>პროდუქტები</th>
                    <th>სტატუსი</th>
                    <th className="right">მოქმედება</th>
                  </tr>
                </thead>
                <tbody>
                  {categories.map((c, index) => (
                    <tr
                      key={c._id}
                      draggable={canOrder}
                      onDragStart={(e) => handleDragStart(e, index)}
                      onDragOver={(e) => handleDragOver(e, index)}
                      onDrop={(e) => handleDrop(e, index)}
                      onDragEnd={handleDragEnd}
                      className={`${canOrder ? 'drag-row' : ''} ${draggedIndex === index ? 'dragging' : ''} ${overIndex === index && draggedIndex !== index ? 'drag-over' : ''}`}
                    >
                      <td>
                        {canOrder && (
                          <span className="drag-handle">
                            <Icon name="drag" size={18} />
                          </span>
                        )}
                      </td>
                      <td className="strong" style={{ paddingLeft: 16 + c.depth * 24 }}>
                        <Icon name={categoryIcon(c)} size={16} /> {c.name}
                      </td>
                      <td>
                        <code className="muted" style={{ fontSize: 13 }}>{c.slug}</code>
                      </td>
                      <td>{c.productCount ?? '—'}</td>
                      <td>
                        <span className={`pill ${c.isActive ? 'pill-success' : 'pill-neutral'}`}>{c.isActive ? 'აქტიური' : 'გამორთული'}</span>
                      </td>
                      <td>
                        <div className="row-actions">
                          {canOpen && (
                            <button className="icon-btn" onClick={() => handleEdit(c)} title="რედაქტირება" aria-label="რედაქტირება">
                              <Icon name="edit" size={17} />
                            </button>
                          )}
                          {can('categories.delete') && (
                            <button className="icon-btn" style={{ color: 'var(--danger)' }} onClick={() => handleDelete(c)} title="წაშლა" aria-label="წაშლა">
                              <Icon name="trash" size={17} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {categories.length === 0 && (
                    <tr>
                      <td colSpan="6" className="empty">
                        კატეგორიები ვერ მოიძებნა
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <form className="card card-pad form-stack" onSubmit={handleSubmit} style={{ maxWidth: 640 }}>
          <h2 className="card-title" style={{ marginBottom: 0 }}>
            {editingId ? 'კატეგორიის რედაქტირება' : 'ახალი კატეგორია'}
          </h2>
          <Alert>{error}</Alert>
          <fieldset disabled={!canFields} className="plain form-stack">
          <Field label="სახელი" required>
            <input className="input" name="name" value={form.name} onChange={handleChange} required autoFocus />
          </Field>
          <Field label="მშობელი კატეგორია">
            <select className="select" name="parentId" value={form.parentId || ''} onChange={handleChange}>
              <option value="">— მთავარი კატეგორია —</option>
              {categories.filter((c) => c._id !== editingId).map((c) => (
                <option key={c._id} value={c._id}>
                  {'— '.repeat(c.depth)}
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="აღწერა">
            <textarea className="textarea" name="description" value={form.description} onChange={handleChange} rows={3} />
          </Field>

          <fieldset className="icon-picker">
            <legend className="field-label">ხატულა</legend>
            {CATEGORY_ICONS.map((name) => (
              <button key={name} type="button" className={`icon-btn ${form.icon === name ? 'on' : ''}`} aria-pressed={form.icon === name} aria-label={name} onClick={() => setForm({ ...form, icon: form.icon === name ? '' : name })}>
                <Icon name={name} size={20} />
              </button>
            ))}
          </fieldset>
          <ImageField label="სურათი" value={form.image} onChange={(image) => setForm((f) => ({ ...f, image }))} />
          <div className="field">
            <span className="field-label">ფილტრები კატალოგში</span>
            <span className="field-hint">გასაღები იგივე უნდა იყოს, რაც პროდუქტის ფილტრის მნიშვნელობაში (მაგ. ram)</span>
            {parentFilters.length > 0 && <span className="field-hint">მშობელი კატეგორიიდან უკვე მოქმედებს: {parentFilters.map((f) => f.label).join(', ')}</span>}
            <RowsEditor
              rows={form.filterConfiguration}
              onChange={(filterConfiguration) => setForm((f) => ({ ...f, filterConfiguration }))}
              addLabel="ფილტრის დამატება"
              columns={[{ key: 'key', placeholder: 'გასაღები' }, { key: 'label', placeholder: 'დასახელება' }, { key: 'unit', placeholder: 'ერთეული' }]}
            />
          </div>
          <Toggle checked={form.isFeatured} onChange={(isFeatured) => setForm((f) => ({ ...f, isFeatured }))}>პოპულარული (მთავარ გვერდზე)</Toggle>
          </fieldset>
          <Toggle checked={form.isActive} onChange={(isActive) => setForm((f) => ({ ...f, isActive }))} disabled={!canStatus}>აქტიური</Toggle>

          <div className="form-actions">
            <button className="btn btn-primary" type="submit" disabled={saving}>
              {saving ? <span className="spinner" /> : <Icon name="check" size={18} />}
              {editingId ? 'განახლება' : 'დამატება'}
            </button>
            <button type="button" className="btn" onClick={() => { resetForm(); setActiveTab('list'); }}>
              გაუქმება
            </button>
          </div>
        </form>
      )}
    </div>
  );
};

export default AdminCategories;
