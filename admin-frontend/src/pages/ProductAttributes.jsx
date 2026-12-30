import { useEffect, useId, useState } from 'react';
import api from '../api/axios';
import Icon from '../components/Icon';
import { Field } from '../components/ui';
import { byField, compatible, incompatibleRows, rangeOf, shownValue, variantKeys } from '../utils/attributes';
import { tr } from '../utils/i18n';

/** კატეგორიის მოქმედი მახასიათებლები, მშობლებისაც: { attributes, usage, loading, error } */
export const useCategoryAttributes = (category) => {
  const [state, setState] = useState({});
  useEffect(() => {
    if (!category) return setState({});
    const controller = new AbortController();
    setState((s) => ({ ...s, loading: true }));
    api.get('/category-attribute-details', { params: { category }, signal: controller.signal }).then(
      ({ data }) => setState(data),
      (err) => !controller.signal.aborted && setState({ error: err })
    );
    return () => controller.abort();
  }, [category]);
  return state;
};

const TextValues = ({ def, rows, known, onChange }) => {
  const list = useId();
  const shown = rows.length ? rows : [{ value: '', valueEn: '' }];
  const update = (index, changes) => onChange(shown.map((r, i) => (i === index ? { ...r, ...changes } : r)));
  return (
    <div className="attribute-text">
      {shown.map((r, i) => (
        <div key={i}>
          <input className="input input-sm" value={r.value} list={list} maxLength={200} aria-label={`${def.label} (KA)`} placeholder={tr('ქართულად', 'In Georgian')} onChange={(e) => update(i, { value: e.target.value })} />
          <input className="input input-sm" value={r.valueEn || ''} lang="en" maxLength={200} aria-label={`${def.label} (EN)`} placeholder="English" onChange={(e) => update(i, { valueEn: e.target.value })} />
          {shown.length > 1 && <button type="button" className="icon-btn danger" aria-label={tr(`${def.label}: მნიშვნელობის წაშლა`, `${def.label}: delete value`)} onClick={() => onChange(shown.filter((_, n) => n !== i))}><Icon name="trash" size={16} /></button>}
        </div>
      ))}
      <datalist id={list}>{known.map((v) => <option key={v.value} value={v.value} />)}</datalist>
      {shown.at(-1).value && <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange([...shown, { value: '', valueEn: '' }])}><Icon name="plus" size={14} />{tr(' კიდევ ერთი', ' Add another')}</button>}
    </div>
  );
};

/** ველი მახასიათებლის ტიპის მიხედვით. rows — მხოლოდ ამ მახასიათებლის მნიშვნელობები */
const ValueInput = ({ def, rows, known, onChange }) => {
  const value = rows[0]?.value ?? '';
  const one = (next) => onChange(next === '' ? [] : [{ value: next, valueEn: '' }]);
  const unit = def.unit && <span className="attribute-unit">{def.unit}</span>;
  if (def.type === 'boolean') {
    return (
      <select className="select input-sm" value={value} aria-label={def.label} onChange={(e) => one(e.target.value)}>
        <option value="">-</option>
        <option value="true">{tr('კი', 'Yes')}</option>
        <option value="false">{tr('არა', 'No')}</option>
      </select>
    );
  }
  if (def.type === 'single') {
    return (
      <select className="select input-sm" value={value} aria-label={def.label} onChange={(e) => onChange(def.values.filter((v) => v.value === e.target.value))}>
        <option value="">-</option>
        {def.values.map((v) => <option key={v.value} value={v.value}>{[shownValue(def, v, 'ka'), v.valueEn].filter((x, i, all) => x && all.indexOf(x) === i).join(' / ')}</option>)}
      </select>
    );
  }
  if (def.type === 'multi') {
    const chosen = new Set(rows.map((r) => r.value));
    return (
      <div className="attribute-options" role="group" aria-label={def.label}>
        {def.values.map((v) => (
          <label key={v.value} className="check" title={v.valueEn}>
            <input type="checkbox" checked={chosen.has(v.value)} onChange={(e) => onChange(def.values.filter((x) => (x.value === v.value ? e.target.checked : chosen.has(x.value))))} /> {shownValue(def, v, 'ka')}
          </label>
        ))}
      </div>
    );
  }
  if (def.type === 'number') {
    return <div className="attribute-number"><input className="input input-sm" type="number" step="any" min={def.min ?? undefined} max={def.max ?? undefined} value={rangeOf(value, def)[0]} aria-label={def.label} onChange={(e) => one(e.target.value)} />{unit}</div>;
  }
  if (def.type === 'range') return <RangeInput def={def} value={value} unit={unit} onChange={one} />;
  return <TextValues def={def} rows={rows} known={known} onChange={onChange} />;
};
const RangeInput = ({ def, value, unit, onChange }) => {
  const [bounds, setBounds] = useState(() => rangeOf(value, def));
  const update = (index, next) => {
    const now = bounds.map((b, i) => (i === index ? next : b));
    setBounds(now);
    const filled = now.filter((x) => x !== '');
    onChange(filled.length === 2 && now[0] !== now[1] ? now.join('-') : filled[0] || '');
  };
  return (
    <div className="attribute-number">
      {[tr('დან', 'from'), tr('მდე', 'to')].map((label, i) => <input key={label} className="input input-sm" type="number" step="any" min={def.min ?? undefined} max={def.max ?? undefined} placeholder={label} aria-label={`${def.label}: ${label}`} value={bounds[i]} onChange={(e) => update(i, e.target.value)} />)}
      {unit}
    </div>
  );
};

/**
 * კატეგორიის მახასიათებლები პროდუქტის ფორმაში. კატეგორიის შეცვლისას თავსებადი მნიშვნელობა თავის ველში რჩება, შეუთავსებელი —
 * ცალკე სიაში ჩანს და მხოლოდ თანამშრომლის გადაწყვეტილებით იშლება.
 */
const ProductAttributes = ({ state, category, rows, stored, variants, disabled, onChange }) => {
  const { attributes, usage = {}, loading, error } = state;
  if (!category) return <p className="muted">{tr('ჯერ აირჩიეთ კატეგორია.', 'Choose a category first.')}</p>;
  if (error) return <p className="muted">{error.response?.status === 403 ? tr('მახასიათებლების ნახვის უფლება არ გაქვთ.', 'You do not have permission to view attributes.') : tr('მახასიათებლები ვერ ჩაიტვირთა. განაახლეთ გვერდი.', 'Could not load the attributes. Refresh the page.')}</p>;
  if (!attributes) return <p className="muted">{loading ? tr('იტვირთება...', 'Loading...') : tr('მახასიათებლების ნახვის უფლება არ გაქვთ.', 'You do not have permission to view attributes.')}</p>;

  const active = byField(attributes.filter((a) => a.isActive), 'order');
  const extra = incompatibleRows(attributes, rows, stored);
  const hidden = new Set(extra.map((r) => r.index));
  const fromVariants = variantKeys(variants);
  const replace = (key, next) => onChange([...rows.filter((r, i) => r.key !== key || hidden.has(i)), ...next.map(({ value, valueEn = '' }) => ({ key, value, valueEn }))]);
  const known = (def) => (usage[def.key]?.values || []);

  return (
    <fieldset disabled={disabled} className="plain form-stack">
      <p className="field-hint">
        {active.length ? tr('გამოიყენება ფილტრში, ძიებაში, ბარათსა და პროდუქტის გვერდზე - კატეგორიის პარამეტრების მიხედვით. ვარიანტებს და მარაგს არ ცვლის.', 'Used in the filter, search, card and product page - according to the category settings. Does not change variants or stock.') : tr('ამ კატეგორიას მახასიათებლები არ აქვს. ემატება კატეგორიის გვერდიდან, ჩანართში „მახასიათებლები და ფილტრები".', 'This category has no attributes. They are added on the category page, in the "Attributes and filters" tab.')}
        {disabled && tr(' შესაცვლელად საჭიროა უფლება „მახასიათებლების შევსება".', ' To change them you need the "Manage attribute values" permission.')}
      </p>
      {extra.length > 0 && (
        <div className="alert alert-warning attribute-extra" role="status">
          <Icon name="alert" size={18} />
          <div>
            <strong>{tr('ამ კატეგორიას არ შეესაბამება', 'Does not match this category')}</strong>
            <p>{extra.some((r) => r.saved) && tr('შენახული მნიშვნელობა პროდუქტში რჩება, მაგრამ საიტზე არ ჩანს. ', 'The saved value stays on the product but is not shown in the store. ')}{extra.some((r) => !r.saved) && tr('ახალი მნიშვნელობა შენახვამდე უნდა მოიხსნას.', 'The new value must be removed before saving.')}</p>
            <ul>
              {extra.map(({ row, index, def, saved }) => (
                <li key={index}>
                  <span><strong>{def?.label || row.key}</strong>: {row.value}</span>
                  <span className={`pill no-dot ${saved ? 'pill-neutral' : 'pill-warning'}`}>{saved ? tr('შენახულია', 'Saved') : tr('ახალი', 'New')}</span>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(rows.filter((_, i) => i !== index))}>{tr('მოხსნა', 'Remove')}</button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      <div className="attribute-fields" key={category}>
        {active.map((def) => {
          const own = rows.filter((r, i) => r.key === def.key && !hidden.has(i)).map((r) => compatible(def, r) || r);
          const Wrapper = ['multi', 'text', 'range'].includes(def.type) ? 'div' : Field;
          const hint = fromVariants.has(def.key) ? tr('საიტზე ჩანს აქტიური ვარიანტების მნიშვნელობები', 'The store shows the values of active variants') : (def.min !== null || def.max !== null) ? tr(`დასაშვებია ${def.min ?? '...'} - ${def.max ?? '...'}`, `Allowed: ${def.min ?? '...'} - ${def.max ?? '...'}`) : undefined;
          const input = <ValueInput def={def} rows={own} known={known(def)} onChange={(next) => replace(def.key, next)} />;
          return Wrapper === Field ? (
            <Field key={def.key} label={def.label} required={def.required} hint={hint}>{input}</Field>
          ) : (
            <div key={def.key} className="field">
              <span className="field-label">{def.label}{def.required && <span className="req">*</span>}</span>
              {input}
              {hint && <span className="field-hint">{hint}</span>}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
};
export default ProductAttributes;
