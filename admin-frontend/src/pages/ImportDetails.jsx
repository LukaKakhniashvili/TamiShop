import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/axios';
import Icon from '../components/Icon';
import LoadError from '../components/LoadError';
import { Alert, Loader } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useConfirmAction, useToast } from '../context/UIContext';
import { useRequest } from '../hooks/useRequest';
import { longDateTime } from '../utils/date';
import { BATCH_PILL } from '../utils/transferText';

const POLL_MS = 1500;
export const BatchStatus = ({ status, t }) => <span className={`pill ${BATCH_PILL[status]}`}>{t.batchStatus[status]}</span>;

/** ერთი იმპორტის მდგომარეობა და შედეგი; მიმდინარე იმპორტს თვითონ ანახლებს */
const ImportDetails = ({ id, t, lang, download, onChanged }) => {
  const { can } = useAuth();
  const toast = useToast();
  const confirmAction = useConfirmAction();
  const [conflicts, setConflicts] = useState([]);
  const { data: b, error, reload } = useRequest((signal) => api.get(`/product-import-details/${id}`, { signal }).then((r) => r.data), id, { keep: true });
  useEffect(() => {
    if (b?.status !== 'processing') return undefined;
    const timer = setTimeout(reload, POLL_MS);
    return () => clearTimeout(timer);
  }, [b, reload]);
  // დაჭერილი ღილაკი გაუქმების შემდეგ ქრება — ფოკუსი ფანჯარაში ბრუნდება, რომ Escape კვლავ მუშაობდეს
  useEffect(() => {
    if (b?.status === 'rolled_back' && document.activeElement === document.body) document.querySelector('.overlay-panel')?.focus();
  }, [b]);
  if (error) return <LoadError error={error} reload={reload} />;
  if (!b) return <Loader />;

  const rollback = async () => {
    setConflicts([]);
    const request = () =>
      api.post(`/product-import-rollback/${id}`).catch((err) => {
        setConflicts(err.response?.data?.conflicts || []);
        throw err;
      });
    const done = await confirmAction(request, { lang, title: t.rollback, message: t.rollbackText, confirmText: t.rollback, cancelText: t.cancel });
    if (!done) return;
    toast({ title: t.rollbackDone });
    reload();
    onChanged?.();
  };
  const row = (label, value) => <div><dt>{label}</dt><dd>{value}</dd></div>;
  return (
    <div className="form-stack">
      {b.status === 'processing' && (
        <>
          <Alert type="info">{t.processing}</Alert>
          <progress className="import-progress" value={b.progress.done} max={b.progress.total || 1} aria-label={t.progress(b.progress.done, b.progress.total)} />
          <p className="muted">{t.progress(b.progress.done, b.progress.total)}</p>
        </>
      )}
      {b.status === 'partial' && <Alert type="warning">{t.partialText}</Alert>}
      {b.status === 'interrupted' && <Alert type="warning">{t.interruptedText}</Alert>}
      {b.rollback && <Alert type="info">{t.rolledBack(b.rollback.products, b.rollback.staffName, longDateTime(b.rollback.at))}</Alert>}
      {conflicts.length > 0 && <Alert>{t.conflicts} {conflicts.map((c) => (typeof c === 'string' ? c : c.sku || c.name)).join(', ')}</Alert>}
      <dl className="summary-details">
        {row(t.status, <BatchStatus status={b.status} t={t} />)}
        {row(t.batchId, <code>{b._id}</code>)}
        {row(t.file, b.fileName)}
        {row(t.format, b.format?.toUpperCase())}
        {row(t.mode, t.modes[b.mode])}
        {row(t.staff, b.staffName)}
        {row(t.started, longDateTime(b.startedAt || b.createdAt))}
        {b.finishedAt && row(t.finished, longDateTime(b.finishedAt))}
        {row(t.summary.total, b.summary?.total ?? '-')}
        {Object.entries(t.result).map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{b.result[key]}</dd></div>)}
      </dl>
      {b.errorCount > 0 && (
        <section>
          <h3 className="field-label">{t.errors} ({b.errorCount})</h3>
          <ul className="import-changes">
            {b.errors.map((e, i) => <li key={i} className="field-error">{t.row} {e.row} {e.sku && <code>{e.sku}</code>} {e.field && <code>{e.field}</code>} {(lang === 'en' && e.messageEn) || e.message}</li>)}
          </ul>
        </section>
      )}
      <div className="form-actions">
        {b.errorCount > 0 && <button type="button" className="btn btn-sm" onClick={() => download(`/product-import-report/${id}`)}><Icon name="download" size={16} /> {t.report}</button>}
        {b.result.stockAdjustments > 0 && can('inventory.view') && can('inventory.history.view') && <Link className="btn btn-sm" to={`/inventory?tab=history&batch=${id}`}><Icon name="clock" size={16} /> {t.movements}</Link>}
        {!['processing', 'rolled_back'].includes(b.status) && can('products.import.rollback') && <button type="button" className="btn btn-sm btn-danger" onClick={rollback}>{t.rollback}</button>}
      </div>
    </div>
  );
};
export default ImportDetails;
