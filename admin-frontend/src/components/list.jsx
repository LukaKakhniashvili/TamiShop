import { useState } from 'react';
import { errorText } from '../api/axios';
import { useToast } from '../context/UIContext';
import { downloadFile } from '../utils/download';
import { tr } from '../utils/i18n';
import Icon from './Icon';
import LoadError from './LoadError';
import { Field, Loader, Pagination } from './ui';

/** სიის გვერდების საერთო ნაწილები: სათაური, ფილტრები, ცხრილი, ექსპორტი. მონაცემი — hooks/useList.js */
export const PageHead = ({ title, text, children }) => (
  <div className="admin-head">
    <div>
      <h1>{title}</h1>
      {text && <p>{text}</p>}
    </div>
    {children && <div className="form-actions">{children}</div>}
  </div>
);

export const Pill = ({ value, labels, pills }) => (value ? <span className={`pill ${pills?.[value] || 'pill-info'}`}>{labels[value] || value}</span> : <span className="muted">-</span>);

/** fields: [{ name, label, type: 'search' | 'select' | 'date', options, placeholder }] */
export const Filters = ({ list, fields }) => (
  <div className="card filters">
    <div className="filters-grid">
      {fields.map((f) => (
        <Field key={f.name} label={f.label}>
          {f.type === 'select' ? (
            <select className="select input-sm" value={list.filters[f.name]} onChange={(e) => list.set(f.name, e.target.value)}>
              {f.all !== false && <option value="">{tr('ყველა', 'All')}</option>}
              {Object.entries(f.options).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          ) : (
            <input className="input input-sm" type={f.type || 'search'} placeholder={f.placeholder} value={list.filters[f.name]} onChange={(e) => list.set(f.name, e.target.value)} />
          )}
        </Field>
      ))}
    </div>
    {list.active && (
      <div className="filters-actions">
        <span className="muted filters-count">{list.data ? tr(`ნაპოვნია: ${list.data.total}`, `Found: ${list.data.total}`) : ''}</span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={list.reset}><Icon name="x" size={16} /> {tr('გასუფთავება', 'Clear')}</button>
      </div>
    )}
  </div>
);

/** სვეტი, რომელსაც sort აქვს, სიას ალაგებს: ფილტრები sort და direction */
const SortHead = ({ list, column }) => {
  const current = list.filters.sort === column.sort;
  const next = current && list.filters.direction === 'desc' ? 'asc' : 'desc';
  return <button type="button" className="sort-button" onClick={() => list.patch({ sort: column.sort, direction: next })}>{column.label}<span aria-hidden="true">{current ? (list.filters.direction === 'asc' ? '▲' : '▼') : ''}</span></button>;
};
const ariaSort = (list, c) => (!c.sort ? undefined : list.filters.sort !== c.sort ? 'none' : list.filters.direction === 'asc' ? 'ascending' : 'descending');

/**
 * სტრიქონზე დაჭერით გახსნა: <tr {...rowProps(open)}>. მართვის ელემენტი სტრიქონში მხოლოდ თავის მოქმედებას ასრულებს, ტექსტის მონიშვნა კი არაფერს ხსნის.
 * კლავიატურისთვის სტრიქონში უნდა იყოს ღილაკი row-link. open არ არის - სტრიქონი ჩვეულებრივია
 */
export const rowProps = (open) =>
  open ? { className: 'clickable', onClick: (e) => !e.target.closest('a, button, input, label, select') && !String(window.getSelection()) && open() } : {};

/** columns: [{ label, render(row), sub(row), className, sort }]; onOpen(row) — სტრიქონი იხსნება; select — მონიშვნა: { all, toggleAll, has(row), toggle(row), label(row) } */
export const DataTable = ({ list, columns, onOpen, empty, select }) => {
  if (list.error) return <LoadError error={list.error} reload={list.reload} />;
  if (!list.data) return <Loader label={tr('იტვირთება...', 'Loading...')} />;
  return (
    <>
      <div className="table-wrap" aria-busy={list.loading}>
        <table className="table">
          <thead>
            <tr>{select && <th><input type="checkbox" className="row-check" checked={select.all} onChange={select.toggleAll} aria-label={tr('ყველას მონიშვნა', 'Select all')} /></th>}{columns.map((c) => <th key={c.label} className={c.className} aria-sort={ariaSort(list, c)}>{c.sort ? <SortHead list={list} column={c} /> : c.label}</th>)}</tr>
          </thead>
          <tbody>
            {list.data.items.map((row) => (
              <tr key={row._id ?? `${row.id}${row.variantId || ''}`} {...rowProps(onOpen && (() => onOpen(row)))}>
                {select && <td><input type="checkbox" className="row-check" checked={select.has(row)} onChange={() => select.toggle(row)} aria-label={select.label(row)} /></td>}
                {columns.map((c, i) => (
                  <td key={c.label} className={c.className}>
                    {i === 0 && onOpen ? <button type="button" className="row-link strong" onClick={() => onOpen(row)} aria-haspopup="dialog">{c.render(row)}</button> : c.render(row)}
                    {Boolean(c.sub?.(row)) && <span className="sub">{c.sub(row)}</span>}
                  </td>
                ))}
              </tr>
            ))}
            {!list.data.items.length && <tr><td colSpan={columns.length + (select ? 1 : 0)} className="empty">{list.active ? tr('ფილტრით არაფერი მოიძებნა', 'Nothing matches the filters') : empty}</td></tr>}
          </tbody>
        </table>
      </div>
      <Pagination page={list.page} totalPages={list.data.pages} onChange={list.setPage} />
    </>
  );
};

export const ExportButton = ({ url, params, children }) => {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      await downloadFile(url, params);
      toast({ title: tr('ექსპორტი დასრულდა', 'Export finished') });
    } catch (err) {
      const empty = err.response?.data?.code === 'EXPORT_EMPTY';
      toast({ type: empty ? 'info' : 'error', title: empty ? tr('ჩანაწერი ვერ მოიძებნა', 'No records found') : tr('ექსპორტი ვერ მოხერხდა', 'Export failed'), description: errorText(err) });
    }
    setBusy(false);
  };
  return <button type="button" className="btn btn-sm" onClick={run} disabled={busy}>{busy ? <span className="spinner" /> : <Icon name="download" size={16} />} {children}</button>;
};

export const Row = ({ label, children }) => (children || children === 0 ? <div><dt>{label}</dt><dd>{children}</dd></div> : null);
export const Section = ({ icon, title, children, action }) => (
  <section className="om-section">
    <h3><Icon name={icon} size={17} /> {title}{action && <span className="om-section-action">{action}</span>}</h3>
    {children}
  </section>
);
