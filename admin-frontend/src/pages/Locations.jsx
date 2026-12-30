import { useState } from 'react';
import api from '../api/axios';
import { locationTypeLabels } from '../constants';
import { useRequest } from '../hooks/useRequest';
import { localized, useTr } from '../utils/i18n';
import { locationTree } from '../utils/locations';
import AdminCrud from './AdminCrud';

/** ვინ შეიძლება იყოს მშობელი — backend/models/Location.js */
const PARENTS = { country: [], region: ['country'], city: ['region', 'country'], area: ['city'] };
const nameOf = (l) => localized(l, 'name');

const Locations = () => {
  const { tr } = useTr();
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const { data, reload } = useRequest((signal) => api.get('/shipping-location-admin-list', { signal }).then((r) => r.data.items));
  const tree = locationTree(data || [], nameOf);
  const matches = (l) => (!type || l.type === type) && (!search.trim() || `${l.name} ${l.nameEn} ${l.code}`.toLowerCase().includes(search.trim().toLowerCase()));
  const filtered = Boolean(search.trim() || type);
  return (
    <AdminCrud
      resource="shipping-location" module="shipping-locations"
      title={tr('მიწოდების ლოკაციები', 'Delivery locations')}
      text={tr('ქვეყანა, რეგიონი, ქალაქი და უბანი, რომელსაც კლიენტი მისამართში ირჩევს', 'Countries, regions, cities and districts customers choose in their address')}
      nameOf={nameOf}
      nameCell={(l) => <span className="tree-name" style={{ '--depth': filtered ? 0 : l.depth }}>{nameOf(l)}{filtered && l.depth > 0 && <span className="sub">{l.path.slice(0, -1).join(' / ')}</span>}</span>}
      arrange={(items) => locationTree(items, nameOf).filter(matches)}
      onSaved={reload}
      toolbar={
        <div className="media-toolbar">
          <input className="input input-sm" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tr('სახელი ან კოდი', 'Name or code')} aria-label={tr('ძიება', 'Search')} />
          <select className="select input-sm" value={type} onChange={(e) => setType(e.target.value)} aria-label={tr('ტიპი', 'Type')}>
            <option value="">{tr('ყველა ტიპი', 'All types')}</option>
            {Object.entries(locationTypeLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </div>
      }
      fields={[
        { name: 'type', label: tr('ტიპი', 'Type'), type: 'select', initial: 'city', options: locationTypeLabels },
        {
          name: 'parent', label: tr('სად შედის', 'Belongs to'), initial: '', when: (f) => PARENTS[f.type]?.length > 0,
          render: ({ form, value, onChange }) => (
            <label className="field">
              <span className="field-label">{tr('სად შედის', 'Belongs to')}<span className="req">*</span></span>
              <select className="select" value={value || ''} onChange={(e) => onChange(e.target.value)} required>
                <option value="">{tr('აირჩიეთ', 'Choose')}</option>
                {tree.filter((l) => PARENTS[form.type].includes(l.type) && l._id !== form._id).map((l) => <option key={l._id} value={l._id}>{l.path.join(' / ')}</option>)}
              </select>
            </label>
          ),
        },
        { name: 'name', label: tr('სახელი', 'Name'), required: true, bilingual: true },
        { name: 'code', label: tr('კოდი', 'Code'), hint: tr('ცარიელი - შეიქმნება ავტომატურად. შექმნის შემდეგ აღარ იცვლება', 'Leave empty to generate it. It cannot be changed later') },
        { name: 'deliveryAvailable', label: tr('მიწოდება ხელმისაწვდომია', 'Delivery is available'), type: 'toggle', initial: true },
        { name: 'order', label: tr('რიგითობა', 'Display order'), type: 'number', step: '1', initial: 0 },
        { name: 'isActive', label: tr('აქტიური', 'Active'), type: 'toggle', initial: true },
      ]}
      columns={[
        { label: tr('ტიპი', 'Type'), render: (l) => locationTypeLabels[l.type] },
        { label: tr('კოდი', 'Code'), render: (l) => <code>{l.code}</code> },
        { label: tr('მიწოდება', 'Delivery'), render: (l) => <span className={`pill no-dot ${l.deliveryAvailable ? 'pill-success' : 'pill-warning'}`}>{l.deliveryAvailable ? tr('ხელმისაწვდომი', 'Available') : tr('მიუწვდომელი', 'Unavailable')}</span> },
      ]}
    />
  );
};
export default Locations;
