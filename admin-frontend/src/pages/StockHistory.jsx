import { useEffect, useState } from 'react';
import api from '../api/axios';
import LoadError from '../components/LoadError';
import { Field, Loader, Pagination } from '../components/ui';
import { useRequest } from '../hooks/useRequest';
import { longDateTime } from '../utils/date';

const EMPTY = { search: '', sku: '', type: '', from: '', to: '', staff: '', order: '' };
const filled = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v));

/** მარაგის ყველა მოძრაობა — მხოლოდ ნახვა. fixed: { product, variant, batch } — კონკრეტული ჩანაწერის ისტორია */
const StockHistory = ({ t, fixed, onShowAll }) => {
  const [filters, setFilters] = useState(EMPTY);
  const [query, setQuery] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const fixedKey = JSON.stringify(fixed);
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(filters);
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [filters, fixedKey]);
  const { data, error, reload } = useRequest((signal) => api.get('/inventory-movement-list', { params: { ...filled(query), ...filled(fixed), page }, signal }).then((r) => r.data), JSON.stringify([query, fixedKey, page]), { keep: true });
  if (error) return <LoadError error={error} reload={reload} />;
  const input = (name, label, props = {}) => (
    <Field label={label}><input className="input input-sm" type="search" value={filters[name]} onChange={(e) => setFilters({ ...filters, [name]: e.target.value })} {...props} /></Field>
  );
  const select = (name, label, options) => (
    <Field label={label}>
      <select className="select input-sm" value={filters[name]} onChange={(e) => setFilters({ ...filters, [name]: e.target.value })}>
        <option value="">{t.all}</option>
        {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select>
    </Field>
  );
  const change = (from, to) => (from === to ? <span className="muted">{to ?? t.notCounted}</span> : <>{from ?? t.notCounted} → <strong>{to ?? t.notCounted}</strong></>);
  return (
    <div>
      {Object.values(fixed).some(Boolean) && (
        <div className="alert alert-info stock-fixed" role="status">
          <span>{t.filteredBy}</span> <button type="button" className="link" onClick={onShowAll}>{t.showAll}</button>
        </div>
      )}
      <div className="card filters">
        <div className="filters-grid">
          {input('search', t.productFilter, { placeholder: t.searchHint })}
          {input('sku', 'SKU')}
          {select('type', t.type, Object.entries(t.types))}
          {select('staff', t.staff, (data?.staff || []).map((s) => [s._id, s.name]))}
          {input('order', t.order, { placeholder: t.orderHint })}
          {input('from', t.from, { type: 'date' })}
          {input('to', t.to, { type: 'date' })}
        </div>
      </div>
      {!data ? (
        <Loader />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>{t.date}</th><th>{t.product}</th><th>{t.type}</th><th>{t.change}</th><th>{t.quantityChange}</th><th>{t.reservedChange}</th><th>{t.reason}</th><th>{t.staff}</th></tr>
            </thead>
            <tbody>
              {data.items.map((m) => (
                <tr key={m._id}>
                  <td className="nowrap muted">{longDateTime(m.createdAt)}</td>
                  <td><span className="strong">{m.name}</span><span className="sub">{m.sku}</span></td>
                  <td>{t.types[m.type] || m.type}<span className="sub">{t.sources[m.source] || m.source}</span></td>
                  <td className="strong nowrap">{m.change > 0 ? `+${m.change}` : m.change}</td>
                  <td className="nowrap">{change(m.previousQuantity, m.newQuantity)}</td>
                  <td className="nowrap">{change(m.previousReserved, m.newReserved)}</td>
                  <td>{m.reason || '-'}{m.comment && <span className="sub">{m.comment}</span>}{m.orderNumber && <span className="sub">{t.order}: {m.orderNumber}</span>}</td>
                  <td>{m.staffName || t.system}</td>
                </tr>
              ))}
              {!data.items.length && <tr><td colSpan="8" className="empty">{t.historyEmpty}</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pagination page={page} totalPages={data.pages} onChange={setPage} />}
    </div>
  );
};
export default StockHistory;
