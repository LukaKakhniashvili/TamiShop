import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api, { errorText } from '../api/axios';
import Icon from '../components/Icon';
import Img from '../components/Img';
import LoadError from '../components/LoadError';
import { rowProps } from '../components/list';
import { Field, Loader, Pagination, Tabs } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useConfirmAction, useToast } from '../context/UIContext';
import { useRequest } from '../hooks/useRequest';
import { shortDateTime } from '../utils/date';
import { downloadFile } from '../utils/download';
import { categoryOptions } from '../utils/categoryNavigation';
import { useLanguage } from '../utils/i18n';
import { INVENTORY_TEXT, STATUS_PILL, localName } from '../utils/inventoryText';
import { CopySku } from './SkuField';
import { AdjustDialog, ThresholdDialog, itemLabel } from './StockDialog';
import StockHistory from './StockHistory';

const EMPTY = { search: '', category: '', brand: '', status: '', sort: 'name' };
// ბარათი → სტატუსის ფილტრი; undefined — მხოლოდ რიცხვი
const CARDS = { total: '', tracked: undefined, untracked: 'not_tracked', inStock: undefined, lowStock: 'low_stock', outOfStock: 'out_of_stock', available: undefined };
const filled = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v));

const Inventory = () => {
  const { can } = useAuth();
  const { lang, toggle } = useLanguage();
  const t = INVENTORY_TEXT[lang];
  const toast = useToast();
  const confirmAction = useConfirmAction();
  const [params, setParams] = useSearchParams();
  const [filters, setFilters] = useState({ ...EMPTY, status: params.get('status') || '' });
  const [query, setQuery] = useState(filters);
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState(null); // { kind: 'adjust' | 'threshold' | 'store', id }
  const [exporting, setExporting] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(filters);
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [filters]);
  const { data, error, reload } = useRequest((signal) => api.get('/inventory-list', { params: { ...filled(query), page }, signal }).then((r) => r.data), JSON.stringify([query, page]), { keep: true });
  // ფილტრის სიები პროდუქტების უფლებას ეყრდნობა; მის გარეშე ეს ფილტრები უბრალოდ არ ჩანს
  const canList = can('products.view');
  const { data: options } = useRequest(
    (signal) => Promise.all([api.get('/category-admin-list', { signal }), api.get('/brand-admin-list', { params: { limit: 200 }, signal })]).then(([c, b]) => ({ category: c.data, brand: b.data.items })),
    canList ? 'options' : null
  );
  const tab = params.get('tab') === 'history' && can('inventory.history.view') ? 'history' : 'stock';
  const showHistory = (extra = {}) => setParams({ tab: 'history', ...filled(extra) });
  if (error) return <LoadError error={error} reload={reload} />;

  const set = (name) => (e) => setFilters({ ...filters, [name]: e.target.value });
  const exportCsv = async () => {
    setExporting(true);
    try {
      await downloadFile('/inventory-export', filled(filters));
      toast({ title: t.exported });
    } catch (err) {
      toast({ type: 'error', title: t.exportFailed, description: errorText(err) });
    }
    setExporting(false);
  };
  const stopTracking = async (item) => {
    const done = await confirmAction(() => api.put(`/inventory-tracking-update/${item.product}`, { variantId: item.variantId, enabled: false }), { lang, title: t.stopTitle, message: t.stopText(itemLabel(item, lang)), confirmText: t.stopTracking, cancelText: t.cancel });
    if (!done) return;
    toast({ title: t.trackingOff, description: itemLabel(item, lang) });
    reload();
  };
  const selected = dialog?.id && data?.items.find((i) => i._id === dialog.id);
  const dialogProps = { t, lang, onClose: () => setDialog(null), onDone: reload };
  // აღრიცხვის გარეშე პოზიციას იგივე ფანჯარა საწყის მარაგს ანიჭებს, ამიტომ სხვა უფლება სჭირდება
  const canAdjust = (item) => can(item.tracked ? 'inventory.adjust' : 'inventory.tracking.manage');
  const adjust = (item) => setDialog({ kind: 'adjust', id: item._id });
  const action = (icon, label, item, onClick) => (
    <button type="button" className="icon-btn" title={label} aria-label={`${itemLabel(item, lang)} - ${label}`} onClick={onClick}><Icon name={icon} size={17} /></button>
  );
  const optionSelect = (name) => options && (
    <Field label={t[name]}>
      <select className="select input-sm" value={filters[name]} onChange={set(name)}>
        <option value="">{t.all}</option>
        {(name === 'category' ? categoryOptions(options.category, (c) => localName(c, lang)) : options[name].map((o) => [o._id, localName(o, lang)])).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
    </Field>
  );

  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>{t.title}</h1>
          <p>{t.subtitle}</p>
        </div>
        <div className="head-actions">
          <button type="button" className="btn btn-ghost" onClick={toggle}>{t.language}</button>
          {can('inventory.threshold.manage') && data && <button type="button" className="btn" onClick={() => setDialog({ kind: 'store' })}><Icon name="settings" size={17} /> {t.storeThreshold}: {data.lowStockThreshold}</button>}
          {can('inventory.export') && <button type="button" className="btn" onClick={exportCsv} disabled={exporting}>{exporting ? <span className="spinner" /> : <Icon name="download" size={18} />} {t.export}</button>}
        </div>
      </div>
      {can('inventory.history.view') && <Tabs active={tab} onChange={(id) => (id === 'history' ? showHistory() : setParams({}))} tabs={[{ id: 'stock', label: t.stockTab, icon: 'box' }, { id: 'history', label: t.historyTab, icon: 'clock' }]} />}
      {tab === 'history' ? (
        <StockHistory t={t} fixed={{ product: params.get('product'), variant: params.get('variant'), batch: params.get('batch') }} onShowAll={() => showHistory()} />
      ) : !data ? (
        <Loader />
      ) : (
        <>
          <div className="stats stock-stats">
            {Object.entries(CARDS).map(([key, status]) => {
              const content = <div><span>{t.cards[key]}</span><strong>{data.summary[key]}</strong></div>;
              return status === undefined ? (
                <div key={key} className="card stat">{content}</div>
              ) : (
                <button key={key} type="button" className="card stat" aria-pressed={filters.status === status} onClick={() => setFilters({ ...filters, status })}>{content}</button>
              );
            })}
          </div>
          <div className="card filters">
            <div className="filters-grid">
              <Field label={t.search}><input className="input input-sm" type="search" placeholder={t.searchHint} value={filters.search} onChange={set('search')} /></Field>
              {optionSelect('category')}
              {optionSelect('brand')}
              <Field label={t.status}>
                <select className="select input-sm" value={filters.status} onChange={set('status')}>
                  <option value="">{t.all}</option>
                  {Object.entries(t.statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </Field>
              <Field label={t.sort}>
                <select className="select input-sm" value={filters.sort} onChange={set('sort')}>
                  {Object.entries(t.sorts).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </Field>
              {JSON.stringify(filters) !== JSON.stringify(EMPTY) && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFilters(EMPTY)} style={{ height: 38 }}><Icon name="x" size={16} /> {t.clear}</button>}
            </div>
          </div>
          <div className="table-wrap">
            <table className="table stock-table">
              <thead>
                <tr>
                  <th>{t.product}</th><th>SKU</th><th>{t.category}</th><th>{t.tracking}</th>
                  <th className="right">{t.onHand}</th><th className="right">{t.reserved}</th><th className="right">{t.available}</th><th className="right">{t.threshold}</th>
                  <th>{t.status}</th><th>{t.updated}</th><th className="right">{t.actions}</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((i) => (
                  <tr key={i._id} {...rowProps(canAdjust(i) && (() => adjust(i)))}>
                    <td>
                      <div className="stock-name">
                        <Img className="thumb-sm" src={i.image} small />
                        <div>
                          {canAdjust(i) ? <button type="button" className="row-link" onClick={() => adjust(i)} aria-haspopup="dialog" aria-label={itemLabel(i, lang)}>{localName(i, lang)}</button> : <span className="strong">{localName(i, lang)}</span>}
                          {i.label && <span className="sub">{localName(i, lang, 'label')}</span>}
                          {!i.isActive && <span className="pill pill-neutral no-dot">{t.hidden}</span>}
                        </div>
                      </div>
                    </td>
                    <td className="nowrap"><CopySku sku={i.sku} /></td>
                    <td>{localName(i.category, lang) || '-'}<span className="sub">{localName(i.brand, lang)}</span></td>
                    <td>{i.tracked ? t.tracked : t.untracked}</td>
                    <td className="right">{i.onHand ?? '-'}</td>
                    <td className="right">{i.tracked ? i.reserved : '-'}</td>
                    <td className="right strong">{i.available ?? '-'}</td>
                    <td className="right" title={i.ownThreshold !== null ? t.ownThreshold : undefined}>{i.tracked ? <>{i.lowStockThreshold}{i.ownThreshold !== null && '*'}</> : '-'}</td>
                    <td><span className={`pill ${STATUS_PILL[i.status]}`}>{t.statuses[i.status]}</span>{!i.tracked && <span className="sub">{i.inStock ? t.forSale : t.notForSale}</span>}</td>
                    <td className="muted stock-date">{i.stockUpdatedAt ? shortDateTime(i.stockUpdatedAt) : '-'}</td>
                    <td>
                      <div className="row-actions">
                        {canAdjust(i) && action(i.tracked ? 'edit' : 'plus', i.tracked ? t.adjust : t.startTracking, i, () => adjust(i))}
                        {can('inventory.threshold.manage') && i.tracked && action('settings', t.editThreshold, i, () => setDialog({ kind: 'threshold', id: i._id }))}
                        {can('inventory.history.view') && action('clock', t.history, i, () => showHistory({ product: i.product, variant: i.variantId }))}
                        {can('inventory.tracking.manage') && i.tracked && action('x', t.stopTracking, i, () => stopTracking(i))}
                      </div>
                    </td>
                  </tr>
                ))}
                {!data.items.length && <tr><td colSpan="11" className="empty">{t.empty}</td></tr>}
              </tbody>
            </table>
          </div>
          <Pagination page={page} totalPages={data.pages} onChange={setPage} />
        </>
      )}
      {dialog?.kind === 'store' && <ThresholdDialog storeThreshold={data.lowStockThreshold} {...dialogProps} />}
      {dialog?.kind === 'threshold' && selected && <ThresholdDialog item={selected} storeThreshold={data.lowStockThreshold} {...dialogProps} />}
      {dialog?.kind === 'adjust' && selected && <AdjustDialog item={selected} {...dialogProps} />}
    </div>
  );
};
export default Inventory;
