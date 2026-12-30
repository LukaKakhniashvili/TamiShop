import { useEffect, useState } from 'react';
import api, { errorText } from '../api/axios';
import Icon from '../components/Icon';
import LoadError from '../components/LoadError';
import Overlay from '../components/Overlay';
import { Field, Loader, Pagination } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/UIContext';
import { useRequest } from '../hooks/useRequest';
import { CONFIRMATION, RESULT, RESULT_PILL, actionLabel, auditSubjects } from '../utils/auditLabels';
import { longDateTime } from '../utils/date';
import { downloadFile } from '../utils/download';
import { useTr } from '../utils/i18n';

const EMPTY = { search: '', action: '', result: '', from: '', to: '' };
const clean = (filters) => Object.fromEntries(Object.entries(filters).filter(([, v]) => v.trim()));
const Result = ({ value }) => <span className={`pill ${RESULT_PILL[value] || RESULT_PILL.success}`}>{RESULT[value] || RESULT.success}</span>;
const Value = ({ value }) => (value === undefined || value === null ? '-' : <pre className="audit-value">{Array.isArray(value) ? value.join('\n') : JSON.stringify(value, null, 2)}</pre>);

const AuditModal = ({ id, onClose }) => {
  const { tr } = useTr();
  const { data: a, error, reload } = useRequest((signal) => api.get(`/audit-details/${id}`, { signal }).then((r) => r.data), id);
  return (
    <Overlay open onClose={onClose} side="center" title={tr(tr('აუდიტის ჩანაწერი', 'Audit entry'), 'Audit entry')}>
      {error ? (
        <LoadError error={error} reload={reload} />
      ) : !a ? (
        <Loader />
      ) : (
        <dl className="summary-details">
          <div><dt>{tr(tr('მოქმედება', 'Action'), 'Action')}</dt><dd>{actionLabel(a.action)}</dd></div>
          <div><dt>{tr(tr('შედეგი', 'Result'), 'Result')}</dt><dd><Result value={a.result} /></dd></div>
          <div><dt>{tr(tr('თარიღი', 'Date'), 'Date')}</dt><dd>{longDateTime(a.createdAt)}</dd></div>
          <div><dt>{tr(tr('თანამშრომელი', 'Staff member'), 'Staff member')}</dt><dd>{a.staffName}{a.staff?.email && ` · ${a.staff.email}`}</dd></div>
          {a.target && <div><dt>{tr(tr('ობიექტი', 'Object'), 'Object')}</dt><dd><code>{a.target}</code></dd></div>}
          {a.role && <div><dt>{tr(tr('როლი', 'Role'), 'Role')}</dt><dd><code>{a.role}</code></dd></div>}
          {a.details && <div><dt>{tr(tr('დეტალები', 'Details'), 'Details')}</dt><dd>{a.details}</dd></div>}
          {a.confirmation && <div><dt>{tr(tr('დადასტურება', 'Confirmation'), 'Confirmation')}</dt><dd>{CONFIRMATION[a.confirmation]}</dd></div>}
          {(a.previous || a.next) && (
            <>
              <div><dt>{tr(tr('წინა მნიშვნელობა', 'Previous value'), 'Previous value')}</dt><dd><Value value={a.previous} /></dd></div>
              <div><dt>{tr(tr('ახალი მნიშვნელობა', 'New value'), 'New value')}</dt><dd><Value value={a.next} /></dd></div>
            </>
          )}
          <div><dt>IP</dt><dd>{a.ip || '-'}</dd></div>
          {a.requestId && <div><dt>{tr(tr('მოთხოვნის ID', 'Request ID'), 'Request ID')}</dt><dd><code>{a.requestId}</code></dd></div>}
        </dl>
      )}
    </Overlay>
  );
};

/** თანამშრომლების მოქმედებების ჟურნალი — მხოლოდ ნახვა */
const Audit = () => {
  const { tr } = useTr();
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
      toast({ title: tr('ექსპორტი დასრულდა', 'Export finished') });
    } catch (err) {
      toast({ type: 'error', title: tr('ექსპორტი ვერ მოხერხდა', 'Export failed'), description: errorText(err) });
    }
    setExporting(false);
  };
  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>{tr(tr('აუდიტი', 'Audit'), 'Audit')}</h1>
          <p>{tr(tr('ვინ, როდის და რა შეასრულა პანელში. ჩანაწერი არ იცვლება და არ იშლება', 'Who did what and when in the admin panel. Entries cannot be changed or deleted'), 'Who did what and when in the admin panel. Entries cannot be changed or deleted')}</p>
        </div>
        {can('audit.export') && (
          <button type="button" className="btn" onClick={exportCsv} disabled={exporting}>
            {exporting ? <span className="spinner" /> : <Icon name="download" size={18} />} {tr('ექსპორტი', 'Export')} (CSV)
          </button>
        )}
      </div>
      <div className="card filters">
        <div className="filters-grid">
          <Field label={tr(tr('ძიება', 'Search'), 'Search')}><input className="input input-sm" type="search" placeholder={tr(tr('თანამშრომელი, დეტალები ან ID...', 'Staff member, details or ID...'), 'Staff member, details or ID...')} value={filters.search} onChange={setFilter('search')} /></Field>
          <Field label={tr(tr('განყოფილება', 'Section'), 'Section')}>
            <select className="select input-sm" value={filters.action} onChange={setFilter('action')}>
              <option value="">{tr(tr('ყველა', 'All'), 'All')}</option>
              {auditSubjects().map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          <Field label={tr(tr('შედეგი', 'Result'), 'Result')}>
            <select className="select input-sm" value={filters.result} onChange={setFilter('result')}>
              <option value="">{tr(tr('ყველა', 'All'), 'All')}</option>
              {Object.entries(RESULT).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          <Field label={tr(tr('თარიღიდან', 'From'), 'From')}><input className="input input-sm" type="date" value={filters.from} onChange={setFilter('from')} /></Field>
          <Field label={tr(tr('თარიღამდე', 'To'), 'To')}><input className="input input-sm" type="date" value={filters.to} onChange={setFilter('to')} /></Field>
        </div>
      </div>
      {!data ? (
        <Loader />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>{tr(tr('თარიღი', 'Date'), 'Date')}</th><th>{tr(tr('თანამშრომელი', 'Staff member'), 'Staff member')}</th><th>{tr(tr('მოქმედება', 'Action'), 'Action')}</th><th>{tr(tr('დეტალები', 'Details'), 'Details')}</th><th>{tr(tr('შედეგი', 'Result'), 'Result')}</th></tr>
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
              {!data.items.length && <tr><td colSpan="5" className="empty">{tr(tr('ჩანაწერი ვერ მოიძებნა', 'No entries found'), 'No entries found')}</td></tr>}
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
