import { useMemo, useState } from 'react';
import api from '../api/axios';
import Icon from '../components/Icon';
import { formatPrice } from '../components/ui';
import { paymentMethodLabels, timeUnitLabels } from '../constants';
import { useRequest } from '../hooks/useRequest';
import { localized, tr, useTr } from '../utils/i18n';
import { locationTree } from '../utils/locations';
import AdminCrud from './AdminCrud';
import { Toggle } from './fields';

const PAYMENTS = ['card', 'cod', 'bank_transfer'];
const Checks = ({ label, hint, options, value = [], onChange }) => (
  <fieldset className="plain">
    <legend className="field-label">{label}</legend>
    <div className="attribute-options">
      {options.map(([id, name]) => (
        <label key={id} className="check"><input type="checkbox" checked={value.includes(id)} onChange={(e) => onChange(e.target.checked ? [...value, id] : value.filter((v) => v !== id))} /> {name}</label>
      ))}
    </div>
    {hint && <span className="field-hint">{hint}</span>}
  </fieldset>
);

/** მრავალი ლოკაციის არჩევა ძებნით */
const LocationPicker = ({ tree, value = [], onChange }) => {
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const found = query ? tree.filter((l) => !value.includes(l._id) && l.path.join(' ').toLowerCase().includes(query)).slice(0, 8) : [];
  const byId = new Map(tree.map((l) => [l._id, l]));
  return (
    <div className="field product-picker">
      <span className="field-label">{tr('სად მოქმედებს', 'Where it is available')}</span>
      {value.length > 0 && <div className="chips">{value.map((id) => <button key={id} type="button" className="btn btn-sm" onClick={() => onChange(value.filter((v) => v !== id))} aria-label={`${byId.get(id)?.path.join(' / ') || id} - ${tr('ამოღება', 'remove')}`}>{byId.get(id)?.path.join(' / ') || id} <Icon name="x" size={14} /></button>)}</div>}
      <input className="input input-sm" type="search" value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()} placeholder={tr('მოძებნეთ ლოკაცია', 'Search for a location')} aria-label={tr('ლოკაციის ძებნა', 'Location search')} />
      {found.length > 0 && <ul className="picker-options">{found.map((l) => <li key={l._id}><button type="button" onClick={() => { onChange([...value, l._id]); setSearch(''); }}>{l.path.join(' / ')}</button></li>)}</ul>}
      <span className="field-hint">{tr('ცარიელი - ყველგან, სადაც მიწოდება ხელმისაწვდომია. რეგიონის არჩევა მის ქალაქებსაც მოიცავს', 'Empty means everywhere delivery is available. Choosing a region includes its cities')}</span>
    </div>
  );
};

/** ლოკაციის ტარიფი საერთო ტარიფს ანაცვლებს; ერთ ლოკაციაზე ორი აქტიური ტარიფი ვერ ინახება */
const Rates = ({ tree, value = [], onChange }) => {
  const set = (i, patch) => onChange(value.map((r, n) => (n === i ? { ...r, ...patch } : r)));
  const number = (r, i, name, label) => (
    <label className="field"><span className="field-label">{label}</span><input className="input input-sm" type="number" min="0" step={name.endsWith('Time') ? 1 : '0.01'} required={name === 'fee'} value={r[name] ?? ''} onChange={(e) => set(i, { [name]: e.target.value })} /></label>
  );
  return (
    <fieldset className="plain form-stack">
      <legend className="field-label">{tr('ტარიფები ლოკაციების მიხედვით', 'Location rates')}</legend>
      {value.map((r, i) => (
        <div key={i} className="variant-row">
          <div className="variant-fields">
            <label className="field rate-location">
              <span className="field-label">{tr('ლოკაცია', 'Location')}</span>
              <select className="select input-sm" required value={r.location || ''} onChange={(e) => set(i, { location: e.target.value })}>
                <option value="">{tr('აირჩიეთ', 'Choose')}</option>
                {tree.map((l) => <option key={l._id} value={l._id}>{l.path.join(' / ')}</option>)}
              </select>
            </label>
            {number(r, i, 'fee', tr('ტარიფი (₾)', 'Fee (₾)'))}
            {!r.noFree && number(r, i, 'freeFrom', tr('უფასოა თანხიდან (₾)', 'Free from (₾)'))}
            {number(r, i, 'minTime', tr('ვადა, მინ.', 'Time, min.'))}
            {number(r, i, 'maxTime', tr('ვადა, მაქს.', 'Time, max.'))}
          </div>
          <div className="variant-foot">
            <Toggle checked={r.isActive !== false} onChange={(isActive) => set(i, { isActive })}>{tr('აქტიური', 'Active')}</Toggle>
            <Toggle checked={r.noFree} onChange={(noFree) => set(i, { noFree, freeFrom: '' })}>{tr('აქ უფასო მიწოდება არ მოქმედებს', 'No free delivery here')}</Toggle>
            <button type="button" className="icon-btn danger" aria-label={tr('ტარიფის წაშლა', 'Remove rate')} onClick={() => onChange(value.filter((_, n) => n !== i))}><Icon name="trash" size={16} /></button>
          </div>
        </div>
      ))}
      <button type="button" className="btn btn-sm rate-add" onClick={() => onChange([...value, { location: '', fee: '', freeFrom: '', minTime: '', maxTime: '', isActive: true }])}><Icon name="plus" size={16} /> {tr('ტარიფის დამატება', 'Add a rate')}</button>
      <span className="field-hint">{tr('ცარიელი ველი საერთო მნიშვნელობას იყენებს', 'Empty fields use the general value')}</span>
    </fieldset>
  );
};

const DeliveryMethods = () => {
  const { lang } = useTr();
  const { data } = useRequest((signal) => api.get('/shipping-location-admin-list', { signal }).then((r) => r.data.items));
  const tree = useMemo(() => locationTree(data || [], (l) => localized(l, 'name')), [data, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const delivery = (f) => f.type !== 'pickup';
  const money = (name, ka, en, hintKa, hintEn) => ({ name, label: tr(ka, en), type: 'number', hint: hintKa && tr(hintKa, hintEn) });
  return (
    <AdminCrud
      resource="shipping-method" module="shipping-methods"
      title={tr('მიწოდების მეთოდები', 'Delivery methods')}
      text={tr('ტარიფები, ვადები და პირობები, რომლებსაც კლიენტი შეკვეთისას ხედავს', 'Fees, delivery times and conditions shown at checkout')}
      nameOf={(m) => localized(m, 'name')}
      fields={[
        { name: 'type', label: tr('ტიპი', 'Type'), type: 'select', initial: 'delivery', options: { delivery: tr('მიწოდება მისამართზე', 'Delivery to an address'), pickup: tr('გატანა წერტილიდან', 'Pickup from a location') } },
        { name: 'name', label: tr('სახელი', 'Name'), required: true, bilingual: true },
        { name: 'code', label: tr('კოდი (ლათინური)', 'Code'), required: true, placeholder: 'standard', hint: tr('შექმნის შემდეგ აღარ იცვლება', 'Cannot be changed later') },
        { name: 'description', label: tr('აღწერა', 'Description'), bilingual: true },
        { name: 'instructions', label: tr('ინსტრუქცია კლიენტისთვის', 'Instructions for the customer'), type: 'textarea', bilingual: true },
        { name: 'fee', label: tr('საერთო ტარიფი (₾)', 'General fee (₾)'), type: 'number', initial: 0 },
        { ...money('freeFrom', 'უფასოა თანხიდან (₾)', 'Free from (₾)', 'ითვლება პროდუქტების ჯამიდან ფასდაკლების შემდეგ. ცარიელი - უფასო არ არის', 'Based on the product total after discounts. Empty means never free'), when: delivery },
        { name: 'minTime', label: tr('ვადა, მინიმუმ', 'Delivery time, minimum'), type: 'number', step: '1', initial: 1 },
        { name: 'maxTime', label: tr('ვადა, მაქსიმუმ', 'Delivery time, maximum'), type: 'number', step: '1', initial: 1 },
        { name: 'timeUnit', label: tr('ვადის ერთეული', 'Time unit'), type: 'select', initial: 'business_days', options: timeUnitLabels },
        money('minOrder', 'მინიმალური შეკვეთა (₾)', 'Minimum order (₾)'),
        money('maxOrder', 'მაქსიმალური შეკვეთა (₾)', 'Maximum order (₾)'),
        { name: 'paymentMethods', initial: [], render: ({ value, onChange }) => <Checks label={tr('გადახდის მეთოდები', 'Payment methods')} hint={tr('არცერთი არ არის მონიშნული - ყველა', 'None selected means all')} options={PAYMENTS.map((p) => [p, paymentMethodLabels[p]])} value={value} onChange={onChange} /> },
        { name: 'locations', initial: [], when: delivery, render: ({ value, onChange }) => <LocationPicker tree={tree} value={value} onChange={onChange} /> },
        { name: 'rates', initial: [], when: delivery, render: ({ value, onChange }) => <Rates tree={tree} value={value} onChange={onChange} /> },
        { name: 'order', label: tr('რიგითობა', 'Display order'), type: 'number', step: '1', initial: 0 },
        { name: 'isActive', label: tr('აქტიური', 'Active'), type: 'toggle', initial: true },
      ]}
      columns={[
        { label: tr('კოდი', 'Code'), render: (m) => <code>{m.code}</code> },
        { label: tr('ტარიფი', 'Fee'), render: (m) => (m.fee ? formatPrice(m.fee) : tr('უფასო', 'Free')) },
        { label: tr('უფასოა', 'Free from'), render: (m) => (m.freeFrom ? tr(`${formatPrice(m.freeFrom)}-დან`, `from ${formatPrice(m.freeFrom)}`) : '-') },
        { label: tr('ვადა', 'Time'), render: (m) => `${[...new Set([m.minTime, m.maxTime])].filter((v) => v !== null).join('-')} ${timeUnitLabels[m.timeUnit]}` },
        { label: tr('ტარიფები', 'Rates'), render: (m) => m.rates?.length || '-' },
      ]}
    />
  );
};
export default DeliveryMethods;
