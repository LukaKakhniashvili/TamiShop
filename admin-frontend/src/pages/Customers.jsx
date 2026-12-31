import { useState } from 'react';
import api, { errorText } from '../api/axios';
import { Tag, personName } from '../components/crm';
import Icon from '../components/Icon';
import LoadError from '../components/LoadError';
import { DataTable, ExportButton, Filters, PageHead } from '../components/list';
import Overlay from '../components/Overlay';
import { Loader, formatPrice } from '../components/ui';
import { statusLabels, statusPill } from '../constants';
import { useAuth } from '../context/AuthContext';
import { useConfirmAction, useToast } from '../context/UIContext';
import { useList } from '../hooks/useList';
import { useOpen } from '../hooks/useOpen';
import { useRequest } from '../hooks/useRequest';
import { longDateTime, shortDate } from '../utils/date';
import { localized, tr } from '../utils/i18n';
import CustomerCrm from './CustomerCrm';

const AccountStatus = ({ active }) => <span className={`pill ${active ? 'pill-success' : 'pill-danger'}`}>{active ? tr('აქტიური', 'Active') : tr('გამორთული', 'Inactive')}</span>;

const CustomerModal = ({ id, onClose, onChanged }) => {
  const { can } = useAuth();
  const toast = useToast();
  const confirmAction = useConfirmAction();
  const [saving, setSaving] = useState(false);
  const { data: c, error, reload, setData } = useRequest((signal) => api.get(`/customer-details/${id}`, { signal }).then((r) => r.data), id);
  const toggle = async () => {
    const isActive = c.isActive === false;
    setSaving(true);
    try {
      const done = await confirmAction(() => api.put(`/customer-status-update/${id}`, { isActive }), { level: isActive ? 'none' : 'confirmation', title: tr('ანგარიშის გათიშვა', 'Deactivate account'), message: tr(`${c.email} ვეღარ შევა მაღაზიაში და ვერ შეუკვეთავს.`, `${c.email} will no longer be able to sign in or order in the store.`), confirmText: tr('გათიშვა', 'Deactivate') });
      if (!done) return setSaving(false);
      setData({ ...c, isActive });
      onChanged(id, { isActive });
      toast({ title: isActive ? tr('ანგარიში გააქტიურდა', 'Account activated') : tr('ანგარიში გაითიშა', 'Account deactivated') });
    } catch (err) {
      toast({ type: 'error', title: errorText(err) });
    }
    return setSaving(false);
  };
  const active = c?.isActive !== false;
  const footer = c && can(active ? 'customers.deactivate' : 'customers.activate') && (
    <button type="button" className={`btn ${active ? 'btn-danger' : 'btn-primary'}`} onClick={toggle} disabled={saving}>
      {saving && <span className="spinner" />} {active ? tr('ანგარიშის გათიშვა', 'Deactivate account') : tr('გააქტიურება', 'Activate')}
    </button>
  );
  return (
    <Overlay open onClose={onClose} side="center" title={tr('კლიენტი', 'Customer')} footer={footer}>
      {error ? (
        <LoadError error={error} reload={reload} />
      ) : !c ? (
        <Loader />
      ) : (
        <div className="form-stack">
          <dl className="summary-details">
            <div><dt>{tr('სახელი და გვარი', 'Full name')}</dt><dd>{c.firstName} {c.lastName}</dd></div>
            <div><dt>{tr('ელ. ფოსტა', 'Email')}</dt><dd>{c.email}</dd></div>
            <div><dt>{tr('ტელეფონი', 'Phone')}</dt><dd>{c.phone ? `${c.phone}${c.phoneVerified ? tr(' · დადასტურებული', ' · verified') : ''}` : '-'}</dd></div>
            <div><dt>{tr('სტატუსი', 'Status')}</dt><dd><AccountStatus active={active} /></dd></div>
            <div><dt>{tr('რეგისტრაცია', 'Registered')}</dt><dd>{longDateTime(c.createdAt)}</dd></div>
            {c.addresses.map((a) => (
              <div key={a._id}><dt>{a.label || tr('მისამართი', 'Address')}</dt><dd>{[a.city, a.street, a.details].filter(Boolean).join(', ')}</dd></div>
            ))}
          </dl>
          {c.orders && <h3 className="card-title">{tr('შეკვეთები (', 'Orders (')}{c.orderCount})</h3>}
          {c.orders && <ul className="recent-orders">
            {c.orders.map((o) => (
              <li key={o._id}>
                <div>
                  <strong>{o.orderNumber || `#${o._id.slice(-6).toUpperCase()}`}</strong>
                  <span className="muted">{shortDate(o.createdAt)}</span>
                </div>
                <span className={`pill ${statusPill[o.status]}`}>{statusLabels[o.status]}</span>
                <strong>{formatPrice(o.totalPrice)}</strong>
              </li>
            ))}
            {!c.orders.length && <li className="muted">{tr('შეკვეთები ჯერ არ არის', 'No orders yet')}</li>}
          </ul>}
          {can('crm.customers.details.view') && <CustomerCrm id={id} />}
        </div>
      )}
    </Overlay>
  );
};

/** ჭდის მინიჭება რამდენიმე კლიენტზე: ჯერ გადახედვა, შემდეგ დადასტურება იმავე რაოდენობით */
const BulkTags = ({ ids, tags, onClear, onDone }) => {
  const toast = useToast();
  const confirmAction = useConfirmAction();
  const [tag, setTag] = useState('');
  const run = async (remove) => {
    const name = localized(tags.find((t) => t._id === tag), 'name');
    const body = { tag, customers: ids, remove };
    try {
      const { data: preview } = await api.post('/crm-tag-bulk-assign', { ...body, preview: true });
      if (!preview.affected) return toast({ type: 'info', title: tr('ცვლილება საჭირო არ არის', 'Nothing to change') });
      const done = await confirmAction(() => api.post('/crm-tag-bulk-assign', { ...body, expected: preview.affected }), { danger: false, title: remove ? tr('ჭდის მოხსნა', 'Remove the tag') : tr('ჭდის მინიჭება', 'Assign the tag'), message: tr(`„${name}": შეიცვლება ${preview.affected} კლიენტი ${preview.selected}-დან.`, `"${name}": ${preview.affected} of ${preview.selected} customer(s) will change.`), confirmText: remove ? tr('მოხსნა', 'Remove') : tr('მინიჭება', 'Assign') });
      if (done) { toast({ title: tr('შენახულია', 'Saved') }); onDone(); }
    } catch (err) {
      toast({ type: 'error', title: tr('ვერ შესრულდა', 'Action failed'), description: errorText(err) });
    }
    return undefined;
  };
  return (
    <div className="card bulk-bar" role="region" aria-label={tr('მონიშნული კლიენტები', 'Selected customers')}>
      <strong>{tr(`მონიშნულია ${ids.length}`, `${ids.length} selected`)}</strong>
      <span>
        <select className="select input-sm" value={tag} onChange={(e) => setTag(e.target.value)} aria-label={tr('ჭდე', 'Tag')}><option value="">{tr('ჭდე', 'Tag')}</option>{tags.map((t) => <option key={t._id} value={t._id}>{localized(t, 'name')}</option>)}</select>
        <button type="button" className="btn btn-sm" disabled={!tag} onClick={() => run(false)}>{tr('მინიჭება', 'Assign')}</button>
        <button type="button" className="btn btn-sm" disabled={!tag} onClick={() => run(true)}>{tr('მოხსნა', 'Remove')}</button>
      </span>
      <button type="button" className="btn btn-ghost btn-sm" onClick={onClear}><Icon name="x" size={16} /> {tr('მონიშვნის მოხსნა', 'Clear selection')}</button>
    </div>
  );
};

/** მაღაზიის კლიენტები. თანამშრომლები ცალკე კოლექციაშია - pages/Users.jsx */
const Customers = () => {
  const { can } = useAuth();
  const crm = can('crm.view');
  const list = useList('/customer-list', { search: '', status: '', from: '', to: '', tag: '', segment: '', sort: 'newest' });
  const [open, setOpen] = useOpen();
  const [selected, setSelected] = useState([]);
  const { data: groups } = useRequest((signal) => Promise.all([api.get('/crm-tag-list', { signal }), api.get('/crm-segment-list', { signal })]).then(([t, s]) => ({ tags: t.data.items, segments: s.data.items }), () => null), crm ? 'crm' : null);
  const rows = list.data?.items || [];
  const all = rows.length > 0 && rows.every((r) => selected.includes(r._id));
  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const names = (items) => Object.fromEntries((items || []).map((i) => [i._id, localized(i, 'name')]));
  const { search, status, from, to } = list.params;
  return (
    <div>
      <PageHead title={tr('კლიენტები', 'Customers')} text={`${tr('მაღაზიაში რეგისტრირებული მომხმარებლები', 'Registered store users')}${list.data ? ` - ${list.data.total}` : ''}`}>
        {can('customers.export') && <ExportButton url="/customer-export" params={{ search, status, from, to }}>{tr('კლიენტების ექსპორტი (CSV)', 'Export customers (CSV)')}</ExportButton>}
      </PageHead>
      <Filters list={list} fields={[
        { name: 'search', label: tr('ძიება', 'Search'), placeholder: tr('სახელი, ელ. ფოსტა ან ტელეფონი...', 'Name, email or phone...') },
        { name: 'status', label: tr('ანგარიშის სტატუსი', 'Account status'), type: 'select', options: { active: tr('აქტიური', 'Active'), inactive: tr('გამორთული', 'Inactive') } },
        ...(groups ? [{ name: 'segment', label: tr('სეგმენტი', 'Segment'), type: 'select', options: names(groups.segments) }, { name: 'tag', label: tr('ჭდე', 'Tag'), type: 'select', options: names(groups.tags) }] : []),
        { name: 'from', label: tr('რეგისტრაცია თარიღიდან', 'Registered from'), type: 'date' }, { name: 'to', label: tr('რეგისტრაცია თარიღამდე', 'Registered until'), type: 'date' },
        { name: 'sort', label: tr('დალაგება', 'Sort by'), type: 'select', all: false, options: { newest: tr('ახალი პირველი', 'Newest first'), name: tr('სახელი', 'Name'), active: tr('ბოლო აქტივობა', 'Last activity') } },
      ]} />
      {can('crm.tags.assign') && groups && selected.length > 0 && <BulkTags ids={selected} tags={groups.tags.filter((t) => t.isActive)} onClear={() => setSelected([])} onDone={() => { setSelected([]); list.reload(); }} />}
      <DataTable
        list={list} onOpen={can('customers.details.view') ? (u) => setOpen(u._id) : undefined} empty={tr('კლიენტები ვერ მოიძებნა', 'No customers found')}
        select={can('crm.tags.assign') && groups?.tags.length ? { all, toggleAll: () => setSelected((s) => (all ? s.filter((id) => !rows.some((r) => r._id === id)) : [...new Set([...s, ...rows.map((r) => r._id)])])), has: (r) => selected.includes(r._id), toggle: (r) => toggle(r._id), label: (r) => `${personName(r)} - ${tr('მონიშვნა', 'select')}` } : undefined}
        columns={[
          { label: tr('კლიენტი', 'Customer'), render: (u) => personName(u), sub: (u) => u.email },
          { label: tr('ტელეფონი', 'Phone'), className: 'nowrap', render: (u) => u.phone || '-', sub: (u) => (u.phone && u.phoneVerified ? tr('დადასტურებული', 'Verified') : '') },
          ...(can('orders.view') ? [{ label: tr('შესყიდვები', 'Purchases'), className: 'nowrap', render: (u) => u.orders, sub: (u) => (u.orders ? formatPrice(u.value) : '') }] : []),
          ...(crm ? [{ label: tr('ჭდეები', 'Tags'), render: (u) => (u.tags?.length ? <div className="tags">{u.tags.map((t) => <Tag key={t._id} tag={t} />)}</div> : '-') }] : []),
          { label: tr('სტატუსი', 'Status'), render: (u) => <AccountStatus active={u.isActive !== false} /> },
          { label: tr('რეგისტრაცია', 'Registered'), className: 'nowrap muted', render: (u) => shortDate(u.createdAt) },
        ]}
      />
      {open && <CustomerModal id={open} onClose={() => setOpen(null)} onChanged={list.reload} />}
    </div>
  );
};
export default Customers;
