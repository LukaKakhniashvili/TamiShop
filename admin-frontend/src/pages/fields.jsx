import { useEffect, useRef, useState } from 'react';
import api from '../api/axios';
import Icon from '../components/Icon';
import Img from '../components/Img';
import RichTextEditor from '../components/RichTextEditor';
import { Field, formatPrice } from '../components/ui';
import { MediaButton } from '../components/MediaPicker';
import { tr } from '../utils/i18n';
import { useUpload } from '../utils/upload';
import { fromDateTimeInput, toDateTimeInput } from '../utils/date';
import { TRANSLATION, isMissing, translationOf } from '../utils/translation';

export { useUpload };

export const Toggle = ({ checked, onChange, disabled = false, children }) => (
  <label className="switch">
    <input type="checkbox" checked={Boolean(checked)} onChange={(e) => onChange(e.target.checked)} disabled={disabled} />
    <span className="track" />
    {children}
  </label>
);

const missingHint = () => tr('თარგმანი აკლია - საიტზე გამოჩნდება ქართული', 'No translation yet - the store will show Georgian');

/** ტექსტი ორ ენაზე გვერდიგვერდ: name და nameEn. ინგლისური არასავალდებულოა. onChange({ ველი: მნიშვნელობა }) */
export const BilingualField = ({ label, name, form, onChange, required, hint, multiline = false, placeholder, ...props }) => {
  const input = (field, extra) =>
    multiline ? (
      <textarea className="textarea" rows={3} value={form[field] || ''} onChange={(e) => onChange({ [field]: e.target.value })} {...props} {...extra} />
    ) : (
      <input className="input" value={form[field] || ''} onChange={(e) => onChange({ [field]: e.target.value })} {...props} {...extra} />
    );
  const en = `${name}En`;
  return (
    <div className="bilingual">
      <Field label={`${label} (KA)`} required={required} hint={hint}>{input(name, { required, placeholder })}</Field>
      <Field label={`${label} (EN)`} hint={isMissing(form[name], form[en]) ? missingHint() : undefined}>{input(en, { lang: 'en' })}</Field>
    </div>
  );
};

/** ფორმატირებული ტექსტი ორ ენაზე: ორივე რედაქტორი ღიაა, ამიტომ ჩანართის შეცვლა შეუნახავ ტექსტს არ კარგავს */
export const BilingualRichText = ({ value, valueEn, onChange, onChangeEn }) => {
  const [lang, setLang] = useState('ka');
  return (
    <div className="form-stack rich-bilingual">
      <div className="language-tabs" role="group" aria-label={tr('ტექსტის ენა', 'Text language')}>
        {[['ka', 'ქართული'], ['en', 'English']].map(([code, label]) => (
          <button key={code} type="button" className={`btn btn-sm ${lang === code ? 'btn-primary' : ''}`} aria-pressed={lang === code} onClick={() => setLang(code)}>
            {label}
          </button>
        ))}
        {isMissing(value, valueEn) && <span className="field-hint">{missingHint()}</span>}
      </div>
      <div hidden={lang !== 'ka'}><RichTextEditor defaultValue={value} onChange={onChange} /></div>
      <div hidden={lang !== 'en'} lang="en"><RichTextEditor defaultValue={valueEn} onChange={onChangeEn} /></div>
    </div>
  );
};

export const TranslationPill = ({ item }) => {
  const [label, pill] = translationOf(item);
  return <span className={`pill no-dot ${pill}`} title={tr(`ინგლისური: ${label}`, `English: ${label}`)}>EN {{ full: '✓', partial: '½' }[item.translationStatus] || '-'}<span className="sr-only"> {label}</span></span>;
};
export const TranslationFilter = ({ value, onChange }) => (
  <Field label={tr('თარგმანი', 'Translation')}>
    <select className="select input-sm" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{tr('ყველა', 'All')}</option>
      {Object.entries(TRANSLATION).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}
    </select>
  </Field>
);

export const ImageField = ({ label, hint, value, onChange }) => {
  const [uploading, upload] = useUpload();
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="image-field">
        {value && <Img src={value} small />}
        <label className="btn btn-sm">
          {uploading ? <span className="spinner" /> : <Icon name="upload" size={16} />} {value ? tr('შეცვლა', 'Replace') : tr('ატვირთვა', 'Upload')}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            disabled={uploading}
            onChange={async (e) => {
              const [url] = await upload(e.target.files);
              if (url) onChange(url);
            }}
          />
        </label>
        <MediaButton onSelect={([url]) => onChange(url)} />
        {value && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange('')}>
            {tr('წაშლა', 'Remove')}
          </button>
        )}
      </div>
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  );
};

/** რამდენიმე პროდუქტის არჩევა ძებნით. value: [{ _id, name, image }] */
export const ProductPicker = ({ label, hint, value = [], onChange, exclude }) => {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState([]);
  useEffect(() => {
    if (query.trim().length < 2) return setFound([]);
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api.get('/product-admin-list', { params: { search: query.trim(), limit: 8 }, signal: controller.signal }).then(({ data }) => setFound(data.products), () => {});
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);
  const ids = new Set([exclude, ...value.map((p) => p._id)]);
  const options = found.filter((p) => !ids.has(p._id));
  return (
    <div className="field product-picker">
      <span className="field-label">{label}</span>
      {value.length > 0 && (
        <ul>
          {value.map((p) => (
            <li key={p._id}>
              <Img src={p.image} small />
              <span>{p.name}</span>
              <button type="button" className="icon-btn" aria-label={`${p.name} - ${tr('ამოღება', 'remove')}`} onClick={() => onChange(value.filter((x) => x._id !== p._id))}>
                <Icon name="x" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input className="input input-sm" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tr('მოძებნეთ სახელით ან კოდით', 'Search by name or code')} aria-label={`${label}: ${tr('ძებნა', 'search')}`} onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()} />
      {options.length > 0 && (
        <ul className="picker-options">
          {options.map((p) => (
            <li key={p._id}>
              <button
                type="button"
                onClick={() => {
                  onChange([...value, { _id: p._id, name: p.name, image: p.image }]);
                  setQuery('');
                }}
              >
                <Img src={p.image} small />
                <span>{p.name}</span>
                <small>{formatPrice(p.price)}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  );
};

/** თბილისის დრო; ინახება UTC-ში */
export const DateTimeInput = ({ value, onChange }) => <input className="input" type="datetime-local" value={toDateTimeInput(value)} onChange={(e) => onChange(fromDateTimeInput(e.target.value))} />;

/** სტრიქონების რედაქტორი (მახასიათებლები, ფილტრები, FAQ). cols — რამდენი ველია ერთ ხაზში; columns: [{ key, placeholder, list?, multiline? }]; list — მინიშნებები: მასივი ან (row) => მასივი */
export const RowsEditor = ({ rows, onChange, columns, addLabel, cols = columns.length }) => {
  const id = useRef(`list-${Math.random().toString(36).slice(2)}`).current;
  const update = (index, key, value) => onChange(rows.map((r, i) => (i === index ? { ...r, [key]: value } : r)));
  return (
    <div className="form-stack rows-editor">
      {rows.map((row, i) => (
        <div key={i} className="spec-edit" style={{ '--cols': cols }}>
          {columns.map((c) =>
            c.multiline ? (
              <textarea key={c.key} className="textarea" rows={2} placeholder={c.placeholder} aria-label={c.placeholder} value={row[c.key] || ''} onChange={(e) => update(i, c.key, e.target.value)} />
            ) : (
              <input
                key={c.key}
                className="input input-sm"
                placeholder={c.placeholder}
                aria-label={c.placeholder}
                value={row[c.key] || ''}
                list={c.list ? (typeof c.list === 'function' ? `${id}-${c.key}-${i}` : `${id}-${c.key}`) : undefined}
                onChange={(e) => update(i, c.key, e.target.value)}
              />
            )
          )}
          {columns.map((c) => typeof c.list === 'function' && (
            <datalist id={`${id}-${c.key}-${i}`} key={c.key}>
              {c.list(row).map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
          ))}
          <button type="button" className="icon-btn danger" aria-label={tr('წაშლა', 'Delete')} onClick={() => onChange(rows.filter((_, n) => n !== i))}>
            <Icon name="trash" size={16} />
          </button>
        </div>
      ))}
      {columns.map((c) => Array.isArray(c.list) && (
        <datalist id={`${id}-${c.key}`} key={c.key}>
          {c.list.map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
      ))}
      <button type="button" className="btn btn-sm" onClick={() => onChange([...rows, Object.fromEntries(columns.map((c) => [c.key, '']))])}>
        <Icon name="plus" size={16} /> {addLabel}
      </button>
    </div>
  );
};

const INPUTS = {
  number: (p) => <input className="input" type="number" step={p.field.step || '0.01'} min="0" value={p.value ?? ''} onChange={(e) => p.onChange(e.target.value)} required={p.field.required} />,
  textarea: (p) => <textarea className="textarea" rows={3} value={p.value || ''} onChange={(e) => p.onChange(e.target.value)} />,
  select: (p) => (
    <select className="select" value={p.value || ''} onChange={(e) => p.onChange(e.target.value)}>
      {Object.entries(p.field.options).map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  ),
  datetime: (p) => <DateTimeInput value={p.value} onChange={p.onChange} />,
  text: (p) => <input className="input" value={p.value || ''} onChange={(e) => p.onChange(e.target.value)} required={p.field.required} placeholder={p.field.placeholder} />,
};
/** ველი კონფიგურაციით — AdminCrud */
export const FormField = ({ field, form, value, onChange, onPatch }) => {
  if (field.render) return field.render({ form, value, onChange, onPatch });
  if (field.bilingual) return <BilingualField label={field.label} name={field.name} form={form} onChange={onPatch} required={field.required} hint={field.hint} placeholder={field.placeholder} multiline={field.type === 'textarea'} />;
  if (field.type === 'toggle') return <Toggle checked={value} onChange={onChange}>{field.label}</Toggle>;
  if (field.type === 'image') return <ImageField label={field.label} hint={field.hint} value={value} onChange={onChange} />;
  if (field.type === 'products') return <ProductPicker label={field.label} hint={field.hint} value={value || []} onChange={onChange} />;
  const Input = INPUTS[field.type || 'text'];
  return (
    <Field label={field.label} hint={field.hint} required={field.required}>
      {Input({ field, value, onChange })}
    </Field>
  );
};
