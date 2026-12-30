import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api, { errorText } from '../api/axios';
import Icon from '../components/Icon';
import LoadError from '../components/LoadError';
import Overlay from '../components/Overlay';
import { Alert, Field, Loader, Pagination, Tabs } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/UIContext';
import { useRequest } from '../hooks/useRequest';
import { longDateTime } from '../utils/date';
import { downloadFile } from '../utils/download';
import { categoryOptions } from '../utils/categoryNavigation';
import { useLanguage } from '../utils/i18n';
import { localName } from '../utils/inventoryText';
import { TRANSFER_TEXT } from '../utils/transferText';
import ImportDetails, { BatchStatus } from './ImportDetails';
import ImportWizard from './ImportWizard';
import { FORMATS } from './ProductExport';

const EMPTY = { search: '', sku: '', category: '', brand: '', active: '', stock: '', translation: '', format: 'xlsx' };

const ExportForm = ({ t, lang, download }) => {
  const { can } = useAuth();
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const { data: options } = useRequest(
    (signal) => Promise.all([api.get('/category-admin-list', { signal }), api.get('/brand-admin-list', { params: { limit: 200 }, signal })]).then(([c, b]) => ({ category: c.data, brand: b.data.items })),
    can('products.view') ? 'options' : null
  );
  const set = (name) => (e) => setForm({ ...form, [name]: e.target.value });
  const input = (name, label) => <Field label={label}><input className="input" type="search" value={form[name]} onChange={set(name)} /></Field>;
  const select = (name, label, list, all = t.all) => (
    <Field label={label}>
      <select className="select" value={form[name]} onChange={set(name)}>
        {all && <option value="">{all}</option>}
        {list.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select>
    </Field>
  );
  const named = (list = []) => list.map((x) => [x._id, localName(x, lang)]);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    await download('/product-export', Object.fromEntries(Object.entries(form).filter(([, v]) => v)), t.exported);
    setBusy(false);
  };
  return (
    <form className="card card-pad form-stack" onSubmit={submit}>
      <p className="muted">{t.exportText}</p>
      <div className="form-grid">
        {options && select('category', t.category, categoryOptions(options.category, (c) => localName(c, lang)))}
        {options && select('brand', t.brand, named(options.brand))}
        {input('search', t.search)}
        {input('sku', 'SKU')}
        {select('active', t.active, [['true', t.activeOn], ['false', t.activeOff]])}
        {select('stock', t.stock, Object.entries(t.stocks))}
        {select('translation', t.translation, Object.entries(t.translations))}
        {select('format', t.format, Object.entries(FORMATS), null)}
      </div>
      <div className="form-actions"><button type="submit" className="btn btn-primary" disabled={busy}>{busy ? <span className="spinner" /> : <Icon name="download" size={18} />} {t.download}</button></div>
    </form>
  );
};

const History = ({ t, lang, download }) => {
  const { can } = useAuth();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState('');
  const { data, error, reload } = useRequest((signal) => api.get('/product-import-list', { params: { page, status: status || undefined }, signal }).then((r) => r.data), `${page}:${status}`, { keep: true });
  if (error) return <LoadError error={error} reload={reload} />;
  if (!data) return <Loader />;
  const resultOf = (r) => [['created', r.created + r.variantsCreated], ['updated', r.updated + r.variantsUpdated], ['unchanged', r.unchanged], ['failed', r.failed], ['stockAdjustments', r.stockAdjustments]];
  return (
    <>
      {!can('products.import.history.view') && <Alert type="info">{t.ownOnly}</Alert>}
      <div className="card filters">
        <div className="filters-grid">
          <Field label={t.status}>
            <select className="select input-sm" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
              <option value="">{t.all}</option>
              {Object.entries(t.batchStatus).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
        </div>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>{t.started}</th><th>{t.finished}</th><th>{t.file}</th><th>{t.staff}</th><th>{t.status}</th><th>{t.summary.total}</th><th>{t.records}</th><th>{t.errors}</th></tr></thead>
          <tbody>
            {data.items.map((b) => (
              <tr key={b._id} className="clickable" onClick={() => setSelected(b._id)}>
                <td className="nowrap">{longDateTime(b.startedAt || b.createdAt)}</td>
                <td className="nowrap muted">{b.finishedAt ? longDateTime(b.finishedAt) : '-'}</td>
                <td><button type="button" className="row-link" aria-haspopup="dialog">{b.fileName}</button><span className="sub">{b.format?.toUpperCase()} · {t.modes[b.mode]}</span><span className="sub"><code>{b._id}</code></span></td>
                <td>{b.staffName}</td>
                <td><BatchStatus status={b.status} t={t} /></td>
                <td>{b.summary?.total ?? '-'}</td>
                <td>{resultOf(b.result).filter(([, n]) => n > 0).map(([key, n]) => <span key={key} className="sub">{t.short[key]}: {n}</span>)}</td>
                <td className="muted">{b.errorCount ? `${b.errorCount}: ${b.errorSummary}` : '-'}</td>
              </tr>
            ))}
            {!data.items.length && <tr><td colSpan="8" className="empty">{t.historyEmpty}</td></tr>}
          </tbody>
        </table>
      </div>
      <Pagination page={page} totalPages={data.pages} onChange={setPage} />
      {selected && (
        <Overlay open onClose={() => setSelected('')} side="center" title={t.details}>
          <ImportDetails id={selected} t={t} lang={lang} download={download} onChanged={reload} />
        </Overlay>
      )}
    </>
  );
};

/** პროდუქტების იმპორტი, ექსპორტი და იმპორტის ისტორია: ჩანართი ჩანს მხოლოდ მაშინ, თუ მისი უფლებაა */
const ImportExport = () => {
  const { can } = useAuth();
  const { lang, toggle } = useLanguage();
  const t = TRANSFER_TEXT[lang];
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const tabs = [
    can('products.import') && { id: 'import', label: t.importTab, icon: 'upload' },
    can('products.export') && { id: 'export', label: t.exportTab, icon: 'download' },
    { id: 'history', label: t.historyTab, icon: 'clock' },
  ].filter((tab) => tab && (tab.id !== 'history' || can(['products.import', 'products.import.history.view'])));
  const active = tabs.find((tab) => tab.id === params.get('tab'))?.id || tabs[0].id;
  const download = async (path, query, message) => {
    try {
      await downloadFile(path, query);
      if (message) toast({ title: message });
    } catch (err) {
      toast({ type: 'error', title: t.downloadFailed, description: errorText(err) });
    }
  };
  const Panel = { import: ImportWizard, export: ExportForm, history: History }[active];
  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>{t.title}</h1>
          <p>{t.subtitle}</p>
        </div>
        <button type="button" className="btn btn-ghost" onClick={toggle}>{t.language}</button>
      </div>
      <Tabs active={active} onChange={(tab) => setParams({ tab })} tabs={tabs} />
      <Panel t={t} lang={lang} download={download} />
    </div>
  );
};
export default ImportExport;
