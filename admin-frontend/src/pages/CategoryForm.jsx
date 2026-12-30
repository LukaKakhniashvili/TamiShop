import { useState } from 'react';
import api, { errorText } from '../api/axios';
import Icon from '../components/Icon';
import Img from '../components/Img';
import { Alert, Field, Submit } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { inheritedFilters } from '../utils/categoryFilters';
import { CATEGORY_ICONS, categoryIcon } from '../utils/categoryIcon';
import { visibilityOf } from '../utils/categoryNavigation';
import { BilingualField, ImageField, RowsEditor, Toggle } from './fields';

const GENERAL = { name: '', nameEn: '', description: '', descriptionEn: '', parentId: '', icon: '', image: '', filterConfiguration: [] };
const NAVIGATION = { showInCatalog: true, order: '', isFeatured: false, homeOrder: '' };
const pick = (source, defaults) => Object.fromEntries(Object.keys(defaults).map((k) => [k, source?.[k] ?? defaults[k]]));

const Section = ({ title, disabled, children }) => (
  <fieldset className="plain form-section" disabled={disabled}>
    <legend>{title}</legend>
    <div className="form-stack">{children}</div>
  </fieldset>
);

/** საიტზე გამოჩენა ფორმის მიმდინარე, ჯერ შეუნახავი მნიშვნელობებით */
const Preview = ({ t, form, ancestors, isNew }) => {
  const visible = visibilityOf(form, ancestors);
  const place = (value) => (value === '' || value === null ? (isNew ? t.last : '') : t.position(value));
  const Row = ({ label, children }) => <div><dt>{label}</dt><dd>{children}</dd></div>;
  const State = ({ on, reason, order }) => <span className={`pill ${on ? 'pill-success' : 'pill-neutral'}`}>{on ? t.shown(place(order)) : t.reasons[reason]}</span>;
  return (
    <section className="category-preview" aria-label={t.preview}>
      <h3>{t.preview}</h3>
      <div className="category-preview-card">
        <span className="category-preview-icon"><Icon name={categoryIcon(form)} size={26} /></span>
        {form.image && <Img src={form.image} small alt="" />}
        <span>
          <strong>{form.name || '…'}</strong>
          <small>{form.nameEn || t.noEnglish}</small>
        </span>
      </div>
      <dl className="summary-details">
        <Row label={t.previewPath}>{[...ancestors.map((c) => c.name), form.name || '…'].join(' / ')}</Row>
        <Row label={t.previewMenu}><State on={visible.menu} reason={visible.menuReason} order={form.order} /></Row>
        <Row label={t.previewHome}><State on={visible.home} reason={visible.homeReason} order={form.homeOrder} /></Row>
      </dl>
    </section>
  );
};

/** category — რედაქტირება; parent — ახალი ქვეკატეგორია; ორივეს გარეშე — ახალი მთავარი */
const CategoryForm = ({ t, tree, category, parent, onSaved, onCancel }) => {
  const { can } = useAuth();
  const [form, setForm] = useState(() => (category ? { ...pick(category, { ...GENERAL, ...NAVIGATION }), isActive: category.isActive } : { ...GENERAL, ...NAVIGATION, parentId: parent?._id || '', isActive: can('categories.activate') }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // სტატუსს, ნავიგაციას და დანარჩენ ველებს სხვადასხვა უფლება აქვს; რისი უფლებაც არ არის, არ იგზავნება
  const canFields = can(category ? 'categories.update' : 'categories.create');
  const canStatus = can(category?.isActive ? 'categories.deactivate' : 'categories.activate');
  const canNavigation = can('categories.navigation.manage');
  const patch = (changes) => setForm((f) => ({ ...f, ...changes }));

  const ancestors = form.parentId ? tree.path(form.parentId) : [];
  const parentFilters = inheritedFilters(tree.all, form.parentId);
  const parents = tree.rows.filter((c) => !category || !tree.path(c._id).some((x) => x._id === category._id));

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    // ნავიგაციიდან მხოლოდ შეცვლილი ველი იგზავნება: ფორმის გახსნის შემდეგ სხვისი გადალაგება არ უნდა დაიკარგოს
    const initial = pick(category, NAVIGATION);
    const navigation = Object.fromEntries(Object.keys(NAVIGATION).filter((k) => String(form[k]) !== String(initial[k])).map((k) => [k, form[k]]));
    const payload = { ...(canFields ? pick(form, GENERAL) : {}), ...(canStatus ? { isActive: form.isActive } : {}), ...(canNavigation ? navigation : {}) };
    try {
      await (category ? api.put(`/category-update/${category._id}`, payload) : api.post('/category-create', payload));
      onSaved(form);
    } catch (err) {
      setError(errorText(err));
      setSaving(false);
    }
  };
  const orderInput = (name, extra) => <input className="input" type="number" min="0" max="100000" step="1" inputMode="numeric" value={form[name]} onChange={(e) => patch({ [name]: e.target.value })} {...extra} />;

  return (
    <form className="card card-pad form-stack category-form" onSubmit={submit}>
      <h2 className="card-title">{category ? t.formEdit : t.formAdd}</h2>
      <Alert>{error}</Alert>
      <Section title={t.general}>
        <fieldset className="plain form-stack" disabled={!canFields}>
          <BilingualField label={t.name} name="name" form={form} onChange={patch} required maxLength={120} />
          <BilingualField label={t.description} name="description" form={form} onChange={patch} multiline maxLength={2000} />
          <Field label={t.parent}>
            <select className="select" value={form.parentId || ''} onChange={(e) => patch({ parentId: e.target.value })}>
              <option value="">{t.root}</option>
              {parents.map((c) => <option key={c._id} value={c._id}>{tree.path(c._id).map((x) => x.name).join(' / ')}</option>)}
            </select>
          </Field>
        </fieldset>
        <div className="field">
          <Toggle checked={form.isActive} onChange={(isActive) => patch({ isActive })} disabled={!canStatus}>{t.active}</Toggle>
          <span className="field-hint">{t.activeHint}</span>
        </div>
      </Section>

      <Section title={t.visual} disabled={!canFields}>
        <fieldset className="icon-picker">
          <legend className="field-label">{t.icon}</legend>
          {CATEGORY_ICONS.map((name) => (
            <button key={name} type="button" className={`icon-btn ${form.icon === name ? 'on' : ''}`} aria-pressed={form.icon === name} aria-label={name} onClick={() => patch({ icon: form.icon === name ? '' : name })}>
              <Icon name={name} size={20} />
            </button>
          ))}
        </fieldset>
        <ImageField label={t.image} hint={t.imageHint} value={form.image} onChange={(image) => patch({ image })} />
      </Section>

      <Section title={t.navigationTitle} disabled={!canNavigation}>
        {!canNavigation && <p className="field-hint">{t.noNavigation}</p>}
        <div className="navigation-setting">
          <div className="field">
            <Toggle checked={form.showInCatalog} onChange={(showInCatalog) => patch({ showInCatalog })}>{t.showInCatalog}</Toggle>
            <span className="field-hint">{t.showInCatalogHint}</span>
          </div>
          <Field label={t.order} hint={category ? t.orderFieldHint : t.orderNew}>{orderInput('order', { disabled: !form.showInCatalog, required: Boolean(category) && form.showInCatalog })}</Field>
        </div>
        <div className="navigation-setting">
          <div className="field">
            <Toggle checked={form.isFeatured} onChange={(isFeatured) => patch({ isFeatured })}>{t.showOnHome}</Toggle>
            <span className="field-hint">{t.homeHint}</span>
          </div>
          <Field label={t.homeOrder} hint={form.homeOrder === '' ? t.orderNew : t.orderFieldHint}>{orderInput('homeOrder', { disabled: !form.isFeatured })}</Field>
        </div>
      </Section>
      <Preview t={t} form={form} ancestors={ancestors} isNew={!category} />

      <Section title={t.filters} disabled={!canFields}>
        <div className="field">
          <span className="field-hint">{t.filtersHint}</span>
          {parentFilters.length > 0 && <span className="field-hint">{t.filtersInherited(parentFilters.map((f) => f.label).join(', '))}</span>}
          <RowsEditor rows={form.filterConfiguration} onChange={(filterConfiguration) => patch({ filterConfiguration })} addLabel={t.addFilter} columns={['key', 'label', 'labelEn', 'unit'].map((key, i) => ({ key, placeholder: t.filterColumns[i] }))} />
        </div>
      </Section>

      <div className="form-actions">
        <Submit loading={saving} className="btn-primary">{category ? t.save : t.create}</Submit>
        <button type="button" className="btn" onClick={onCancel}>{t.cancel}</button>
      </div>
    </form>
  );
};
export default CategoryForm;
