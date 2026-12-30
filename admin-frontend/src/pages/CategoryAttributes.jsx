import { useState } from 'react';
import Icon from '../components/Icon';
import { Alert, Field, Loader } from '../components/ui';
import { useConfirm } from '../context/UIContext';
import { MAX_CARD_LIMIT, OVERRIDABLE, byField, newAttribute, overridesOf, previewCard, previewValues, reorder, shownValue } from '../utils/attributes';
import { moveItem } from '../utils/categoryNavigation';
import AttributeDialog from './AttributeDialog';
import { MoveButtons } from './CategoryTree';

const FLAGS = { required: 'manage', filterable: 'filters', searchable: 'filters', showInDetails: 'manage', showOnCard: 'cards' };

/** მყიდველის ფილტრების პანელი. რიგითობა აქვე იცვლება */
const FilterPreview = ({ t, lang, attributes, usage, canOrder, onOrder }) => {
  const filters = byField(attributes.filter((a) => a.isActive && a.filterable), 'filterOrder');
  return (
    <section className="category-preview" aria-label={t.filterPreview}>
      <h3>{t.filterPreview}</h3>
      <div className="filter-preview">
        {[t.brand, t.price].map((name) => <div key={name}><strong>{name}</strong><small className="muted">{t.always}</small></div>)}
        {filters.map((a, i) => {
          const values = previewValues(a, usage[a.key]);
          const name = (lang === 'en' && a.labelEn) || a.label;
          return (
            <div key={a.key}>
              <div className="filter-preview-head">
                <strong>{name}</strong>
                {canOrder && <span className="row-actions"><MoveButtons t={t} name={name} index={i} total={filters.length} onMove={(to) => onOrder(moveItem(filters, i, to))} /></span>}
              </div>
              {a.type === 'range' ? (
                <div className="range-preview">{[t.from, t.to].map((label, n) => <input key={label} className="input input-sm" readOnly tabIndex={-1} aria-label={`${name}: ${label}`} placeholder={`${label} ${[a.min, a.max][n] ?? ''} ${a.unit}`.trim()} />)}</div>
              ) : (
                values.slice(0, 6).map((v) => <span key={v.value} className={`filter-preview-value ${v.count ? '' : 'muted'}`}><i /> {shownValue(a, v, lang)} <small>({v.count})</small></span>)
              )}
              {values.length > 6 && a.type !== 'range' && <small className="muted">+{values.length - 6}</small>}
              {!values.some((v) => v.count) && <small className="muted">{t.noValues}</small>}
            </div>
          );
        })}
      </div>
      <p className="field-hint">{filters.length ? t.filterNote : t.filterEmpty}</p>
    </section>
  );
};

const CardPreview = ({ t, lang, attributes, usage, limit, inheritedLimit, hasParent, canEdit, onLimit, onOrder }) => {
  const shown = byField(attributes.filter((a) => a.isActive && a.showOnCard), 'cardOrder');
  const line = previewCard(attributes, usage, limit || inheritedLimit, lang);
  return (
    <section className="category-preview" aria-label={t.cardPreview}>
      <h3>{t.cardPreview}</h3>
      <div className="card-preview">
        <span className="category-preview-icon"><Icon name="box" size={26} /></span>
        <span>
          <strong>{t.sampleProduct}</strong>
          {line.length ? <small data-testid="card-line">{line.join(' · ')}</small> : <small className="muted">{t.cardEmpty}</small>}
        </span>
      </div>
      {shown.length > 0 && (
        <ol className="card-order">
          {shown.map((a, i) => (
            <li key={a.key}>
              <span className={i < (limit || inheritedLimit) ? '' : 'muted'}>{i + 1}. {(lang === 'en' && a.labelEn) || a.label}</span>
              {canEdit && <span className="row-actions"><MoveButtons t={t} name={a.label} index={i} total={shown.length} onMove={(to) => onOrder(moveItem(shown, i, to))} /></span>}
            </li>
          ))}
        </ol>
      )}
      <Field label={t.cardLimit}>
        <select className="select input-sm" value={limit ?? ''} disabled={!canEdit} onChange={(e) => onLimit(e.target.value ? Number(e.target.value) : null)}>
          <option value="">{(hasParent ? t.cardInherit : t.cardDefault)(inheritedLimit)}</option>
          {Array.from({ length: MAX_CARD_LIMIT }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
        </select>
      </Field>
    </section>
  );
};

/**
 * „მახასიათებლები და ფილტრები" ჩანართი. state: { attributes, inherited, cardSpecLimit, inheritedCardLimit, usage } — CategoryForm ტვირთავს და ინახავს.
 * onChange(ცვლილებები) — { attributes } ან { cardSpecLimit }.
 */
const CategoryAttributes = ({ t, lang, state, rights, hasParent, onChange, onRetry }) => {
  const confirm = useConfirm();
  const [editing, setEditing] = useState(null);
  const [dragged, setDragged] = useState(null);
  const [over, setOver] = useState(null);
  if (state.error) return <div className="form-stack"><Alert>{t.loadError}</Alert><div><button type="button" className="btn btn-sm" onClick={onRetry}>{t.retry}</button></div></div>;
  if (!state.attributes) return <Loader />;

  const { attributes, usage } = state;
  const parents = new Map(state.inherited.map((a) => [a.key, a]));
  const rows = byField(attributes, 'order');
  const setAll = (next) => onChange({ attributes: next });
  const update = (key, changes) => setAll(attributes.map((a) => (a.key === key ? { ...a, ...changes } : a)));
  const move = (from, to) => setAll(reorder(attributes, 'order', moveItem(rows, from, to)));
  const nameOf = (a) => (lang === 'en' && a.labelEn) || a.label;
  const remove = async (a) => {
    if (await confirm({ title: t.removeTitle, message: t.removeText(nameOf(a), usage[a.key]?.products || 0), confirmText: t.removeConfirm, cancelText: t.cancel })) setAll(attributes.filter((x) => x.key !== a.key));
  };
  const readOnly = !Object.values(rights).some(Boolean);

  return (
    <div className="form-stack">
      <p className="field-hint">{readOnly ? t.readOnly : t.intro}</p>
      <div className="table-wrap">
        <table className="table attribute-table">
          <thead>
            <tr>{Object.entries(t.columns).map(([key, label]) => <th key={key} className={key in FLAGS ? 'center' : key === 'actions' ? 'right' : undefined}>{label}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((a, i) => {
              const parent = a.inherited ? parents.get(a.key) : null;
              const changed = overridesOf(a, parent);
              const off = parent && !parent.isActive;
              return (
                <tr
                  key={a.key}
                  data-key={a.key}
                  draggable={rights.manage}
                  onDragStart={(e) => {
                    setDragged(i);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', a.key);
                  }}
                  onDragOver={(e) => {
                    if (dragged === null) return;
                    e.preventDefault();
                    setOver(i);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragged !== null && dragged !== i) move(dragged, i);
                  }}
                  onDragEnd={() => {
                    setDragged(null);
                    setOver(null);
                  }}
                  className={`${rights.manage ? 'drag-row' : ''} ${dragged === i ? 'dragging' : ''} ${over === i && dragged !== i ? 'drag-over' : ''} ${a.isActive ? '' : 'attribute-off'}`}
                >
                  <td className="strong">
                    <div className="category-name">
                      {rights.manage && <span className="drag-handle"><Icon name="drag" size={16} /></span>}
                      <span>
                        {nameOf(a)}
                        <code className="sub">{a.key}</code>
                        <span className="attribute-tags">
                          <span className={`pill no-dot ${a.inherited ? 'pill-info' : 'pill-neutral'}`}>{a.inherited ? t.inherited(a.sourceName) : t.local}</span>
                          {changed.length > 0 && <span className="pill no-dot pill-accent">{t.overridden}</span>}
                          {usage[a.key] && <span className="muted">{t.products(usage[a.key].products)}</span>}
                        </span>
                      </span>
                    </div>
                  </td>
                  <td>{t.types[a.type]}{a.unit && <span className="sub">{a.unit}</span>}</td>
                  {Object.entries(FLAGS).map(([flag, right]) => (
                    <td key={flag} className="center">
                      <input type="checkbox" className="row-check" checked={a[flag]} disabled={!rights[right]} aria-label={t.toggle(nameOf(a), t.columns[flag])} onChange={(e) => update(a.key, { [flag]: e.target.checked })} />
                    </td>
                  ))}
                  <td>
                    <label className="switch attribute-status" title={off ? t.parentOff : undefined}>
                      <input type="checkbox" checked={a.isActive} disabled={!rights.activate || Boolean(off)} aria-label={t.toggle(nameOf(a), t.active)} onChange={(e) => update(a.key, { isActive: e.target.checked })} />
                      <span className="track" />
                      <span className="nowrap">{a.isActive ? t.active : t.inactive}</span>
                    </label>
                  </td>
                  <td>
                    <div className="row-actions">
                      {rights.manage && <MoveButtons t={t} name={nameOf(a)} index={i} total={rows.length} onMove={(to) => move(i, to)} />}
                      {!readOnly && <button type="button" className="icon-btn" aria-label={t.edit(nameOf(a))} title={t.edit(nameOf(a))} onClick={() => setEditing(a)}><Icon name="edit" size={17} /></button>}
                      {changed.length > 0 && !readOnly && <button type="button" className="icon-btn" aria-label={t.reset(nameOf(a))} title={t.reset(nameOf(a))} onClick={() => update(a.key, Object.fromEntries(OVERRIDABLE.map((f) => [f, parent[f]])))}><Icon name="refresh" size={17} /></button>}
                      {!a.inherited && rights.manage && <button type="button" className="icon-btn danger" aria-label={t.remove(nameOf(a))} title={t.remove(nameOf(a))} onClick={() => remove(a)}><Icon name="trash" size={17} /></button>}
                    </div>
                  </td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan="9" className="empty">{t.empty}</td></tr>}
          </tbody>
        </table>
      </div>
      {rights.manage && (
        <div className="attribute-toolbar">
          <button type="button" className="btn btn-sm" onClick={() => setEditing({ ...newAttribute(attributes), isActive: rights.activate, filterable: rights.filters, searchable: rights.filters })}><Icon name="plus" size={16} /> {t.add}</button>
          <span className="field-hint">{t.orderHint}</span>
        </div>
      )}
      <div className="attribute-previews">
        <FilterPreview t={t} lang={lang} attributes={attributes} usage={usage} canOrder={rights.filters} onOrder={(list) => setAll(reorder(attributes, 'filterOrder', list))} />
        <CardPreview t={t} lang={lang} attributes={attributes} usage={usage} limit={state.cardSpecLimit} inheritedLimit={state.inheritedCardLimit} hasParent={hasParent} canEdit={rights.cards} onLimit={(cardSpecLimit) => onChange({ cardSpecLimit })} onOrder={(list) => setAll(reorder(attributes, 'cardOrder', list))} />
      </div>
      {editing && (
        <AttributeDialog
          t={t}
          attribute={editing}
          parent={parents.get(editing.key)}
          others={attributes}
          usage={usage[editing.key]}
          rights={rights}
          onClose={() => setEditing(null)}
          onSave={(next) => {
            setAll(editing.key ? attributes.map((a) => (a.key === editing.key ? next : a)) : [...attributes, next]);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
};
export default CategoryAttributes;
