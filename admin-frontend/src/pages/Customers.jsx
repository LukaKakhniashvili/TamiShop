import { useMemo, useState } from 'react';
import api, { errorText } from '../api/axios';
import Icon from '../components/Icon';
import LoadError from '../components/LoadError';
import Overlay from '../components/Overlay';
import { Field, Loader, Pagination, formatPrice, getInitials } from '../components/ui';
import { statusLabels, statusPill } from '../constants';
import { useAuth } from '../context/AuthContext';
import { useConfirmAction, useToast } from '../context/UIContext';
import { useRequest } from '../hooks/useRequest';
import { longDateTime, shortDate } from '../utils/date';
import { downloadFile } from '../utils/download';
import { tr } from '../utils/i18n';

const PAGE_SIZE = 10;
const emptyFilters = { search: '', status: '', from: '', to: '' };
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
        </div>
      )}
    </Overlay>
  );
};

/** მაღაზიის კლიენტები. თანამშრომლები ცალკე კოლექციაშია — pages/Users.jsx */
const Customers = () => {
  const { can } = useAuth();
  const details = can('customers.details.view');
  const toast = useToast();
  const [filters, setFilters] = useState(emptyFilters);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [exporting, setExporting] = useState(false);
  const { data, error, reload, setData } = useRequest((signal) => api.get('/customer-list', { signal }).then((r) => r.data));

  // იგივე ფილტრები მოქმედებს CSV ექსპორტზეც (GET /api/customer-export)
  const customers = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    const [since, until] = [filters.from && new Date(`${filters.from}T00:00:00.000+04:00`), filters.to && new Date(`${filters.to}T23:59:59.999+04:00`)];
    return (data || []).filter(
      (u) =>
        (!q || [u.firstName, u.lastName, u.email, u.phone].some((v) => v?.toLowerCase().includes(q))) &&
        (!filters.status || (u.isActive !== false) === (filters.status === 'active')) &&
        (!since || new Date(u.createdAt) >= since) &&
        (!until || new Date(u.createdAt) <= until)
    );
  }, [data, filters]);
  if (error) return <LoadError error={error} reload={reload} />;

  const setFilter = (key) => (e) => {
    setFilters({ ...filters, [key]: e.target.value });
    setPage(1);
  };
  const exportCustomers = async () => {
    setExporting(true);
    try {
      await downloadFile('/customer-export', Object.fromEntries(Object.entries(filters).filter(([, v]) => v.trim())));
      toast({ title: tr('ექსპორტი დასრულდა', 'Export complete') });
    } catch (err) {
      const empty = err.response?.data?.code === 'EXPORT_EMPTY';
      toast({ type: empty ? 'info' : 'error', title: empty ? tr('კლიენტები ვერ მოიძებნა', 'No customers found') : tr('ექსპორტი ვერ მოხერხდა', 'Export failed'), description: errorText(err) });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>{tr('კლიენტები', 'Customers')}</h1>
          <p>{tr('მაღაზიაში რეგისტრირებული მომხმარებლები', 'Registered store users')}{data ? ` - ${data.length}` : ''}</p>
        </div>
        {can('customers.export') && (
          <button type="button" className="btn" onClick={exportCustomers} disabled={exporting}>
            {exporting ? <span className="spinner" /> : <Icon name="download" size={18} />}{tr(' კლიენტების ექსპორტი (CSV)', ' Export customers (CSV)')}
          </button>
        )}
      </div>
      <div className="card filters">
        <div className="filters-grid">
          <Field label={tr('ძიება', 'Search')}>
            <input className="input input-sm" type="search" placeholder={tr('სახელი, ელ. ფოსტა ან ტელეფონი...', 'Name, email or phone...')} value={filters.search} onChange={setFilter('search')} />
          </Field>
          <Field label={tr('ანგარიშის სტატუსი', 'Account status')}>
            <select className="select input-sm" value={filters.status} onChange={setFilter('status')}>
              <option value="">{tr('ყველა', 'All')}</option>
              <option value="active">{tr('აქტიური', 'Active')}</option>
              <option value="inactive">{tr('გამორთული', 'Inactive')}</option>
            </select>
          </Field>
          <Field label={tr('რეგისტრაცია თარიღიდან', 'Registered from')}>
            <input className="input input-sm" type="date" value={filters.from} onChange={setFilter('from')} />
          </Field>
          <Field label={tr('რეგისტრაცია თარიღამდე', 'Registered until')}>
            <input className="input input-sm" type="date" value={filters.to} onChange={setFilter('to')} />
          </Field>
        </div>
      </div>
      {!data ? (
        <Loader />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{tr('კლიენტი', 'Customer')}</th>
                <th>{tr('ტელეფონი', 'Phone')}</th>
                <th>{tr('მისამართი', 'Address')}</th>
                <th>{tr('სტატუსი', 'Status')}</th>
                <th>{tr('რეგისტრაცია', 'Registered')}</th>
              </tr>
            </thead>
            <tbody>
              {customers.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((u) => (
                <tr key={u._id} className={details ? 'clickable' : ''} onClick={(e) => details && !e.target.closest('button') && setSelected(u._id)}>
                  <td>
                    <div className="person">
                      <span className="avatar">{getInitials(u)}</span>
                      <div>
                        {details ? <button type="button" className="row-link" onClick={() => setSelected(u._id)} aria-haspopup="dialog">{u.firstName} {u.lastName}</button> : <strong>{u.firstName} {u.lastName}</strong>}
                        <span className="sub">{u.email}</span>
                      </div>
                    </div>
                  </td>
                  <td className="nowrap">
                    {u.phone || '-'}
                    {u.phone && u.phoneVerified && <span className="sub">{tr('დადასტურებული', 'Verified')}</span>}
                  </td>
                  <td>{u.address?.city && u.address?.street ? `${u.address.city}, ${u.address.street}` : '-'}</td>
                  <td><AccountStatus active={u.isActive !== false} /></td>
                  <td className="nowrap muted">{longDateTime(u.createdAt)}</td>
                </tr>
              ))}
              {!customers.length && (
                <tr>
                  <td colSpan="5" className="empty">{tr('კლიენტები ვერ მოიძებნა', 'No customers found')}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} totalPages={Math.ceil(customers.length / PAGE_SIZE)} onChange={setPage} />
      {selected && <CustomerModal id={selected} onClose={() => setSelected(null)} onChanged={(id, patch) => setData(data.map((u) => (u._id === id ? { ...u, ...patch } : u)))} />}
    </div>
  );
};
export default Customers;
