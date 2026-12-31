import { useEffect, useState } from 'react';
import api from '../api/axios';
import { bilingual, localized, tr } from '../utils/i18n';
import Icon from './Icon';

export const TAG_COLORS = bilingual({ gray: ['ნაცრისფერი', 'Gray'], orange: ['ნარინჯისფერი', 'Orange'], green: ['მწვანე', 'Green'], blue: ['ლურჯი', 'Blue'], purple: ['იისფერი', 'Purple'], red: ['წითელი', 'Red'] });
export const Tag = ({ tag, onRemove }) => (
  <span className={`tag tag-${tag.color}`}>{localized(tag, 'name')}{onRemove && <button type="button" onClick={onRemove} aria-label={`${localized(tag, 'name')} - ${tr('მოხსნა', 'remove')}`}><Icon name="x" size={13} /></button>}</span>
);
export const personName = (u) => [u?.firstName, u?.lastName].filter(Boolean).join(' ') || u?.email || `#${String(u?._id || '').slice(-6)}`;

/** კლიენტების არჩევა ძებნით. value: [{ _id, firstName, lastName, email }] */
export const CustomerPicker = ({ label, hint, value = [], onChange }) => {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState([]);
  useEffect(() => {
    if (query.trim().length < 2) return setFound([]);
    const controller = new AbortController();
    const timer = setTimeout(() => api.get('/crm-customer-search', { params: { search: query.trim() }, signal: controller.signal }).then(({ data }) => setFound(data.items), () => {}), 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query]);
  const options = found.filter((u) => !value.some((v) => v._id === u._id));
  return (
    <div className="field product-picker">
      <span className="field-label">{label}{value.length > 0 && ` (${value.length})`}</span>
      {value.length > 0 && <div className="person-chips">{value.map((u) => <span key={u._id} className="tag"><span title={u.email}>{personName(u)}</span><button type="button" onClick={() => onChange(value.filter((x) => x._id !== u._id))} aria-label={`${personName(u)} - ${tr('მოხსნა', 'remove')}`}><Icon name="x" size={13} /></button></span>)}</div>}
      <input className="input input-sm" type="search" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()} placeholder={tr('სახელი, ელ. ფოსტა ან ტელეფონი', 'Name, email or phone')} aria-label={`${label}: ${tr('ძებნა', 'search')}`} />
      {options.length > 0 && <ul className="picker-options">{options.map((u) => <li key={u._id}><button type="button" onClick={() => { onChange([...value, u]); setQuery(''); }}><span>{personName(u)}</span><small>{u.email}</small></button></li>)}</ul>}
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  );
};

/** რამდენიმე ჩანაწერის მონიშვნა. options: [[id, დასახელება]] */
export const CheckList = ({ label, hint, options, value = [], onChange }) => {
  const ids = value.map((v) => v?._id || v);
  return (
    <fieldset className="plain field">
      <legend className="field-label">{label}</legend>
      {options.length ? <div className="attribute-options">{options.map(([id, name]) => <label key={id} className="check"><input type="checkbox" checked={ids.includes(id)} onChange={() => onChange(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id])} /> {name}</label>)}</div> : <span className="field-hint">{tr('ჩანაწერი ჯერ არ არის', 'No records yet')}</span>}
      {hint && <span className="field-hint">{hint}</span>}
    </fieldset>
  );
};
