import { useState } from 'react';
import api from '../api/axios';
import Icon from '../components/Icon';
import { Alert, Pagination, Tabs } from '../components/ui';
import { useConfirmAction } from '../context/UIContext';
import { useSubmit } from '../hooks/useSubmit';
import { longDateTime } from '../utils/date';
import { OPERATION_PILL } from '../utils/transferText';
import ImportDetails from './ImportDetails';

const MAX_BYTES = 5 * 1024 * 1024;
const ROWS = 50;
const shown = (value, t) => (value === null || value === undefined || value === '' ? <em>{t.empty}</em> : String(value).slice(0, 160));

const Steps = ({ step, t }) => (
  <ol className="steps">
    {t.steps.map((label, i) => <li key={label} className={i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}><span>{i < step ? <Icon name="check" size={14} /> : i + 1}</span> {label}</li>)}
  </ol>
);

const Preview = ({ plan, t, lang }) => {
  const [filter, setFilter] = useState(plan.summary.invalid ? 'invalid' : 'all');
  const [page, setPage] = useState(1);
  const kindOf = (r) => (r.errors.length ? 'invalid' : r.operation);
  const rows = plan.rows.filter((r) => filter === 'all' || kindOf(r) === filter);
  const count = (key) => plan.rows.filter((r) => kindOf(r) === key).length;
  return (
    <>
      <div className="stats">
        {Object.entries(t.summary).map(([key, label]) => <div key={key} className="card stat"><div><span>{label}</span><strong>{plan.summary[key]}</strong></div></div>)}
      </div>
      <Tabs
        active={filter}
        onChange={(id) => {
          setFilter(id);
          setPage(1);
        }}
        tabs={[{ id: 'all', label: t.all, count: plan.rows.length }, ...Object.entries(t.operations).map(([id, label]) => ({ id, label, count: count(id) }))]}
      />
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>{t.row}</th><th>{t.kind}</th><th>SKU</th><th>{t.name}</th><th>{t.operation}</th><th>{t.changes}</th></tr></thead>
          <tbody>
            {rows.slice((page - 1) * ROWS, page * ROWS).map((r) => (
              <tr key={`${r.kind}-${r.row}`}>
                <td>{r.row}</td>
                <td>{t.kinds[r.kind]}</td>
                <td className="nowrap"><code>{r.sku || '-'}</code></td>
                <td>{r.name || '-'}</td>
                <td><span className={`pill ${OPERATION_PILL[kindOf(r)]}`}>{t.operations[kindOf(r)]}</span></td>
                <td>
                  <ul className="import-changes">
                    {r.errors.map((e, i) => <li key={`e${i}`} className="field-error"><code>{e.field}</code> {lang === 'en' ? e.messageEn : e.message}</li>)}
                    {r.warnings.map((w, i) => <li key={`w${i}`} className="muted"><code>{w.field}</code> {lang === 'en' ? w.messageEn : w.message}</li>)}
                    {r.changes.map((c) => <li key={c.field}><code>{c.field}</code> {r.operation === 'create' ? shown(c.next, t) : <>{shown(c.previous, t)} → <strong>{shown(c.next, t)}</strong></>}</li>)}
                  </ul>
                </td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan="6" className="empty">{t.noRows}</td></tr>}
          </tbody>
        </table>
      </div>
      <Pagination page={page} totalPages={Math.ceil(rows.length / ROWS)} onChange={setPage} />
    </>
  );
};

/** ფაილი და რეჟიმი → შემოწმება და preview → დადასტურება → შედეგი. დადასტურებამდე პროდუქტები არ იცვლება */
const ImportWizard = ({ t, lang, download }) => {
  const confirmAction = useConfirmAction();
  const [file, setFile] = useState(null);
  const [mode, setMode] = useState('upsert');
  const [plan, setPlan] = useState(null);
  const [batch, setBatch] = useState('');
  const [over, setOver] = useState(false);
  const [fileError, setFileError] = useState('');
  const { error, setError, busy, submit } = useSubmit(async () => {
    const { data } = await api.post('/product-import-validate', file, { params: { mode }, headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name) } });
    setPlan(data);
  });
  const choose = (next) => {
    if (!next) return;
    setError('');
    const problem = !/\.(csv|xlsx)$/i.test(next.name) ? t.badFile : next.size > MAX_BYTES ? t.bigFile : '';
    setFileError(problem);
    setFile(problem ? null : next);
  };
  const reset = () => {
    setPlan(null);
    setBatch('');
    setFile(null);
    setError('');
  };
  const execute = async () => {
    const response = await confirmAction(() => api.post(`/product-import-execute/${plan.plan}`), { lang, danger: false, title: t.executeTitle, message: t.executeText(plan.summary), confirmText: t.execute, cancelText: t.cancel });
    if (response) setBatch(response.data.batch);
  };

  if (batch) {
    return (
      <div className="form-stack">
        <Steps step={2} t={t} />
        <section className="card card-pad"><ImportDetails id={batch} t={t} lang={lang} download={download} /></section>
        <div className="form-actions"><button type="button" className="btn" onClick={reset}><Icon name="plus" size={18} /> {t.newImport}</button></div>
      </div>
    );
  }
  if (plan) {
    const actions = (
      <div className="form-actions">
        {plan.ready && <button type="button" className="btn btn-primary" onClick={execute}><Icon name="check" size={18} /> {t.execute}</button>}
        {plan.summary.invalid > 0 && <button type="button" className="btn" onClick={() => download(`/product-import-report/${plan.plan}`)}><Icon name="download" size={18} /> {t.report}</button>}
        <button type="button" className="btn" onClick={reset}>{t.back}</button>
      </div>
    );
    return (
      <div className="import-preview">
        <Steps step={1} t={t} />
        <p><strong>{plan.fileName}</strong> · {t.modes[plan.mode]}</p>
        {plan.summary.invalid > 0 ? <Alert>{t.hasErrors(plan.summary.invalid)}</Alert> : plan.ready ? <Alert type="success">{t.ready} {t.expires(longDateTime(plan.expiresAt))}</Alert> : <Alert type="info">{t.noChanges}</Alert>}
        {plan.importedBefore && <Alert type="warning">{t.repeated(plan.importedBefore.staffName, longDateTime(plan.importedBefore.createdAt))}</Alert>}
        {actions}
        <Preview plan={plan} t={t} lang={lang} />
      </div>
    );
  }
  return (
    <form className="form-stack" onSubmit={submit}>
      <Steps step={0} t={t} />
      <section className="card card-pad form-stack">
        <Alert>{fileError || error}</Alert>
        <input type="file" id="import-file" className="sr-only" accept=".csv,.xlsx" onChange={(e) => { choose(e.target.files[0]); e.target.value = ''; }} />
        <label
          htmlFor="import-file"
          className={`upload-zone ${over ? 'over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); choose(e.dataTransfer.files[0]); }}
        >
          <Icon name="upload" size={28} />
          <span>{file ? `${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)` : t.chooseFile}</span>
          <small>{t.fileHint}</small>
        </label>
        <fieldset className="plain form-stack">
          <legend className="field-label">{t.mode}</legend>
          {Object.entries(t.modes).map(([value, label]) => (
            <label className="check" key={value}>
              <input type="radio" name="mode" checked={mode === value} onChange={() => setMode(value)} />
              <span>{label}<br /><small className="muted">{t.modeHints[value]}</small></span>
            </label>
          ))}
        </fieldset>
        <ul className="import-rules">{t.rules.map((rule) => <li key={rule}>{rule}</li>)}</ul>
        <div className="form-actions">
          <button type="submit" className="btn btn-primary" disabled={!file || busy}>{busy ? <span className="spinner" /> : <Icon name="check" size={18} />} {busy ? t.validating : t.validate}</button>
          <span className="field-hint">{t.nothingYet}</span>
        </div>
        <div className="input-row import-template">
          <span className="field-label">{t.template}</span>
          {['xlsx', 'csv'].map((format) => <button key={format} type="button" className="btn btn-sm" onClick={() => download('/product-import-template', { format })}><Icon name="download" size={16} /> {format.toUpperCase()}</button>)}
        </div>
      </section>
    </form>
  );
};
export default ImportWizard;
