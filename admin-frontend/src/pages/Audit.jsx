import { useEffect, useState } from 'react';
import api, { errorText } from '../api/axios';
import Icon from '../components/Icon';
import LoadError from '../components/LoadError';
import Overlay from '../components/Overlay';
import { Field, Loader, Pagination } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/UIContext';
import { useRequest } from '../hooks/useRequest';
import { AUDIT_SUBJECTS, CONFIRMATION, RESULT, actionLabel } from '../utils/auditLabels';
import { longDateTime } from '../utils/date';
import { downloadFile } from '../utils/download';

const EMPTY = { search: '', action: '', result: '', from: '', to: '' };
const clean = (filters) => Object.fromEntries(Object.entries(filters).filter(([, v]) => v.trim()));
const Result = ({ value }) => {
  const [label, pill] = RESULT[value] || RESULT.success;
  return <span className={`pill ${pill}`}>{label}</span>;
};
const Value = ({ value }) => (value === undefined || value === null ? '-' : <pre className="audit-value">{Array.isArray(value) ? value.join('\n') : JSON.stringify(value, null, 2)}</pre>);

const AuditModal = ({ id, onClose }) => {
  const { data: a, error, reload } = useRequest((signal) => api.get(`/audit-details/${id}`, { signal }).then((r) => r.data), id);
  return (
    <Overlay open onClose={onClose} side="center" title="აუდიტის ჩანაწერი">
      {error ? (
        <LoadError error={error} reload={reload} />
      ) : !a ? (
        <Loader />
      ) : (
        <dl className="summary-details">
          <div><dt>მოქმედება</dt><dd>{actionLabel(a.action)}</dd></div>
          <div><dt>შედეგი</dt><dd><Result value={a.result} /></dd></div>
          <div><dt>თარიღი</dt><dd>{longDateTime(a.createdAt)}</dd></div>
          <div><dt>თანამშრომელი</dt><dd>{a.staffName}{a.staff?.email && ` · ${a.staff.email}`}</dd></div>
          {a.target && <div><dt>ობიექტი</dt><dd><code>{a.target}</code></dd></div>}
          {a.role && <div><dt>როლი</dt><dd><code>{a.role}</code></dd></div>}
          {a.details && <div><dt>დეტალები</dt><dd>{a.details}</dd></div>}
          {a.confirmation && <div><dt>დადასტურება</dt><dd>{CONFIRMATION[a.confirmation]}</dd></div>}
          {(a.previous || a.next) && (
            <>
              <div><dt>წინა მნიშვნელობა</dt><dd><Value value={a.previous} /></dd></div>
              <div><dt>ახალი მნიშვნელობა</dt><dd><Value value={a.next} /></dd></div>
            </>
          )}
          <div><dt>IP</dt><dd>{a.ip || '-'}</dd></div>
          {a.requestId && <div><dt>მოთხოვნის ID</dt><dd><code>{a.requestId}</code></dd></div>}
        </dl>
      )}
    </Overlay>
  );
};

/** თანამშრომლების მოქმედებების ჟურნალი — მხოლოდ ნახვა */
const Audit = () => {
  const { can } = useAuth();
  const toast = useToast();
  const [filters, setFilters] = useState(EMPTY);
  const [query, setQuery] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [exporting, setExporting] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(filters);
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [filters]);
  const { data, error, reload } = useRequest((signal) => api.get('/audit-list', { params: { ...clean(query), page }, signal }).then((r) => r.data), JSON.stringify([query, page]), { keep: true });
  if (error) return <LoadError error={error} reload={reload} />;
  const details = can('audit.details.view');
  const setFilter = (key) => (e) => setFilters({ ...filters, [key]: e.target.value });
  const exportCsv = async () => {
    setExporting(true);
    try {
      await downloadFile('/audit-export', clean(filters));
      toast({ title: 'ექსპორტი დასრულდა' });
    } catch (err) {
      toast({ type: 'error', title: 'ექსპორტი ვერ მოხერხდა', description: errorText(err) });
    }
    setExporting(false);
  };
  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>აუდიტი</h1>
          <p>ვინ, როდის და რა შეასრულა პანელში. ჩანაწერი არ იცვლება და არ იშლება</p>
        </div>
        {can('audit.export') && (
          <button type="button" className="btn" onClick={exportCsv} disabled={exporting}>
            {exporting ? <span className="spinner" /> : <Icon name="download" size={18} />} ექსპორტი (CSV)
          </button>
        )}
      </div>
      <div className="card filters">
        <div className="filters-grid">
          <Field label="ძიება"><input className="input input-sm" type="search" placeholder="თანამშრომელი, დეტალები ან ID..." value={filters.search} onChange={setFilter('search')} /></Field>
          <Field label="განყოფილება">
            <select className="select input-sm" value={filters.action} onChange={setFilter('action')}>
              <option value="">ყველა</option>
              {Object.entries(AUDIT_SUBJECTS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          <Field label="შედეგი">
            <select className="select input-sm" value={filters.result} onChange={setFilter('result')}>
              <option value="">ყველა</option>
              {Object.entries(RESULT).map(([value, [label]]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          <Field label="თარიღიდან"><input className="input input-sm" type="date" value={filters.from} onChange={setFilter('from')} /></Field>
          <Field label="თარიღამდე"><input className="input input-sm" type="date" value={filters.to} onChange={setFilter('to')} /></Field>
        </div>
      </div>
      {!data ? (
        <Loader />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>თარიღი</th><th>თანამშრომელი</th><th>მოქმედება</th><th>დეტალები</th><th>შედეგი</th></tr>
            </thead>
            <tbody>
              {data.items.map((a) => (
                <tr key={a._id} className={details ? 'clickable' : ''} onClick={details ? () => setSelected(a._id) : undefined}>
                  <td className="nowrap muted">{longDateTime(a.createdAt)}</td>
                  <td>{a.staffName}</td>
                  <td>{details ? <button type="button" className="row-link" aria-haspopup="dialog">{actionLabel(a.action)}</button> : actionLabel(a.action)}</td>
                  <td className="muted">{a.details || '-'}</td>
                  <td><Result value={a.result} /></td>
                </tr>
              ))}
              {!data.items.length && <tr><td colSpan="5" className="empty">ჩანაწერი ვერ მოიძებნა</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pagination page={page} totalPages={data.pages} onChange={setPage} />}
      {selected && <AuditModal id={selected} onClose={() => setSelected(null)} />}
    </div>
  );
};
export default Audit;
