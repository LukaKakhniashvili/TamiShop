import { useState } from 'react';
import Icon from '../components/Icon';
import Overlay from '../components/Overlay';
import { Alert, Field } from '../components/ui';
import { moveItem } from '../utils/categoryNavigation';
import { TYPES, attributeKey, compatible, isListed, isNumeric } from '../utils/attributes';
import { MoveButtons } from './CategoryTree';
import { BilingualField, Toggle } from './fields';

/** დასაშვები მნიშვნელობები ორ ენაზე; რიგითობა ფილტრშიც ეს არის */
const ValuesEditor = ({ t, values, onChange }) => {
  const update = (index, changes) => onChange(values.map((v, i) => (i === index ? { ...v, ...changes } : v)));
  return (
    <div className="attribute-values">
      {values.map((v, i) => (
        <div key={i}>
          <input className="input input-sm" value={v.value} aria-label={`${t.valueKa} ${i + 1}`} placeholder={t.valueKa} maxLength={200} onChange={(e) => update(i, { value: e.target.value })} />
          <input className="input input-sm" lang="en" value={v.valueEn} aria-label={`${t.valueEn} ${i + 1}`} placeholder={t.valueEn} maxLength={200} onChange={(e) => update(i, { valueEn: e.target.value })} />
          <span className="row-actions">
            <MoveButtons t={t} name={v.value || String(i + 1)} index={i} total={values.length} onMove={(to) => onChange(moveItem(values, i, to))} />
            <button type="button" className="icon-btn danger" aria-label={t.remove(v.value || String(i + 1))} onClick={() => onChange(values.filter((_, n) => n !== i))}><Icon name="trash" size={16} /></button>
          </span>
        </div>
      ))}
      <button type="button" className="btn btn-sm" onClick={() => onChange([...values, { value: '', valueEn: '' }])}><Icon name="plus" size={16} /> {t.addValue}</button>
    </div>
  );
};

/** ერთი მახასიათებელი. rights: { manage, activate, filters, cards } — რისი უფლებაც არ არის, გათიშულია */
const AttributeDialog = ({ t, attribute, parent, others, usage, rights, onSave, onClose }) => {
  const [form, setForm] = useState(attribute);
  const [error, setError] = useState('');
  const isNew = !attribute.key;
  const inherited = attribute.inherited;
  const patch = (changes) => setForm((f) => ({ ...f, ...changes }));
  const missing = isListed(form.type) ? (usage?.values || []).filter((v) => !compatible({ ...form, values: form.values.filter((x) => x.value) }, v)) : [];

  const submit = (e) => {
    e.preventDefault();
    e.stopPropagation(); // ფანჯარა კატეგორიის ფორმის შიგნითაა: React-ის submit მშობელ ფორმამდე არ უნდა მივიდეს
    const key = isNew ? attributeKey(form.key || form.label) : attribute.key;
    const values = form.values.map((v) => ({ value: v.value.trim() || v.valueEn.trim(), valueEn: v.valueEn.trim() })).filter((v) => v.value);
    const taken = isNew && others.find((a) => a.key === key);
    const limits = [form.min, form.max].map((n) => (n === null || n === '' ? null : Number(n)));
    const problem = !form.label.trim() ? t.errors.label : !key ? t.errors.key : taken ? t.errors.duplicate(taken.label) : isListed(form.type) && !values.length ? t.errors.values : limits.every((n) => n !== null) && limits[0] > limits[1] ? t.errors.limits : '';
    if (problem) return setError(problem);
    return onSave({ ...form, key, label: form.label.trim(), values, min: limits[0], max: limits[1], ...Object.fromEntries(['order', 'filterOrder', 'cardOrder'].map((f) => [f, Number(form[f]) || 0])) });
  };
  const flag = (name, allowed) => <Toggle checked={form[name]} disabled={!allowed || (name === 'isActive' && parent && !parent.isActive)} onChange={(v) => patch({ [name]: v })}>{t.flags[name]}</Toggle>;
  const order = (name, allowed) => <Field label={t[name]}><input className="input input-sm" type="number" min="0" max="100000" step="1" value={form[name]} disabled={!allowed} onChange={(e) => patch({ [name]: e.target.value })} /></Field>;

  return (
    <Overlay
      open
      side="center"
      className="attribute-dialog"
      title={isNew ? t.addTitle : form.label}
      onClose={onClose}
      footer={
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onClose}>{t.cancel}</button>
          <button type="submit" form="attribute-form" className="btn btn-primary">{t.done}</button>
        </div>
      }
    >
      <form id="attribute-form" className="form-stack" onSubmit={submit} noValidate>
        <Alert>{error}</Alert>
        {inherited && <Alert type="info">{t.fromParent(attribute.sourceName)}</Alert>}
        {usage?.products > 0 && <Alert type="info">{t.usage(usage.products)}</Alert>}
        {!inherited && (
          <fieldset className="plain form-stack" disabled={!rights.manage}>
            <BilingualField label={t.label} name="label" form={form} onChange={patch} required maxLength={80} />
            <div className="form-grid">
              <Field label={t.type} hint={t.typeHints[form.type]}>
                <select className="select" value={form.type} onChange={(e) => patch({ type: e.target.value })}>{TYPES.map((type) => <option key={type} value={type}>{t.types[type]}</option>)}</select>
              </Field>
              <Field label={t.key} hint={t.keyHint}>
                <input className="input" value={isNew ? form.key : attribute.key} placeholder={attributeKey(form.label)} disabled={!isNew} maxLength={60} onChange={(e) => patch({ key: e.target.value })} onBlur={() => patch({ key: attributeKey(form.key) })} />
              </Field>
            </div>
            {!isListed(form.type) && form.type !== 'boolean' && <BilingualField label={t.unit} name="unit" form={form} onChange={patch} maxLength={20} />}
            {isNumeric(form.type) && (
              <div className="form-grid">
                {['min', 'max'].map((name) => <Field key={name} label={t[name]} hint={t.limitsHint}><input className="input" type="number" step="any" value={form[name] ?? ''} onChange={(e) => patch({ [name]: e.target.value })} /></Field>)}
              </div>
            )}
            {isListed(form.type) && (
              <div className="field">
                <span className="field-label">{t.values}</span>
                {missing.length > 0 && (
                  <div className="alert alert-info">
                    <Icon name="info" size={18} />
                    <span>{t.usedValues(missing.length)} <button type="button" className="link-btn" onClick={() => patch({ values: [...form.values.filter((v) => v.value), ...missing.map(({ value, valueEn }) => ({ value, valueEn }))] })}>{t.addUsed}</button></span>
                  </div>
                )}
                <ValuesEditor t={t} values={form.values} onChange={(values) => patch({ values })} />
              </div>
            )}
          </fieldset>
        )}
        <fieldset className="plain form-section">
          <legend>{t.display}</legend>
          <div className="attribute-flags">
            {flag('isActive', rights.activate)}
            {flag('required', rights.manage)}
            {flag('filterable', rights.filters)}
            {flag('searchable', rights.filters)}
            {flag('showInDetails', rights.manage)}
            {flag('showOnCard', rights.cards)}
          </div>
          <div className="attribute-orders">
            {order('order', rights.manage)}
            {order('filterOrder', rights.filters)}
            {order('cardOrder', rights.cards)}
          </div>
          {form.showOnCard && form.type !== 'boolean' && (
            <fieldset className="plain" disabled={!rights.cards}><BilingualField label={t.suffix} name="cardSuffix" form={form} onChange={patch} hint={t.suffixHint} maxLength={20} /></fieldset>
          )}
        </fieldset>
      </form>
    </Overlay>
  );
};
export default AttributeDialog;
