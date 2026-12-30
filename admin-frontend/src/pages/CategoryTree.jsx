import { useState } from 'react';
import Icon from '../components/Icon';
import { useAuth } from '../context/AuthContext';
import { visibilityOf } from '../utils/categoryNavigation';
import { categoryIcon } from '../utils/categoryIcon';
import { TranslationPill } from './fields';

/** რიგითობის ისრები. ბოლო პოზიციაზე ღილაკი ფოკუსს ინარჩუნებს (aria-disabled), რომ კლავიატურით გადატანა არ გაწყდეს */
export const MoveButtons = ({ t, name, index, total, busy, onMove }) =>
  [['up', index - 1], ['down', index + 1]].map(([key, to]) => {
    const off = busy || to < 0 || to >= total;
    return (
      <button key={key} type="button" className={`icon-btn move-${key}`} aria-disabled={off || undefined} aria-label={t[key](name)} title={t[key](name)} onClick={() => !off && onMove(to)}>
        <Icon name="chevronDown" size={17} />
      </button>
    );
  });

/** კატეგორიების გასაშლელი ხე. rows — ხილული ხაზები (AdminCategories), onMove(category, ახალი ინდექსი) */
const CategoryTree = ({ t, tree, rows, expanded, forceOpen, onToggle, canOrder, busy, onMove, onRejected, onEdit, onAddChild, onDelete }) => {
  const { can, hasAnyPermission } = useAuth();
  const canOpen = hasAnyPermission(['categories.update', 'categories.activate', 'categories.deactivate', 'categories.navigation.manage', 'categories.attributes.view']);
  const [dragged, setDragged] = useState(null);
  const [over, setOver] = useState(null);
  const sameParent = (c) => dragged && (dragged.parentId || null) === (c.parentId || null);
  // სხვა მშობელზე ბრაუზერი drop-ს არ უშვებს — მიზეზი აქ იხსნება
  const cancelDrag = () => {
    const target = over && tree.byId.get(over);
    if (dragged && target && !sameParent(target)) onRejected();
    endDrag();
  };
  const endDrag = () => {
    setDragged(null);
    setOver(null);
  };
  const drop = (e, c) => {
    e.preventDefault();
    const source = dragged;
    endDrag();
    if (!source || source._id === c._id || !sameParent(c)) return;
    onMove(source, tree.siblingsOf(c).findIndex((x) => x._id === c._id));
  };

  return (
    <div className="table-wrap">
      <table className="table category-table">
        <thead>
          <tr>
            <th>{t.name}</th>
            <th>{t.translation}</th>
            <th>{t.products}</th>
            <th>{t.status}</th>
            <th>{t.navigation}</th>
            <th className="right">{t.actions}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => {
            const children = tree.childrenOf(c._id);
            const siblings = tree.siblingsOf(c);
            const open = forceOpen || expanded.has(c._id);
            const visible = visibilityOf(c, tree.path(c._id).slice(0, -1));
            return (
              <tr
                key={c._id}
                draggable={canOrder && !busy}
                onDragStart={(e) => {
                  setDragged(c);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', c._id);
                }}
                onDragOver={(e) => {
                  if (!dragged) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = sameParent(c) ? 'move' : 'none';
                  setOver(c._id);
                }}
                onDrop={(e) => drop(e, c)}
                onDragEnd={cancelDrag}
                className={`${canOrder ? 'drag-row' : ''} ${dragged?._id === c._id ? 'dragging' : ''} ${over === c._id && dragged?._id !== c._id && sameParent(c) ? 'drag-over' : ''} ${visible.menu ? '' : 'row-muted'}`}
              >
                <td className="strong">
                  <div className="category-name" style={{ paddingLeft: Math.min(c.depth, 6) * 24 }}>
                    {canOrder && <span className="drag-handle"><Icon name="drag" size={16} /></span>}
                    {children.length > 0 ? (
                      <button type="button" className="icon-btn tree-toggle" aria-expanded={open} aria-label={(open ? t.collapse : t.expand)(c.name)} onClick={() => onToggle(c._id)} disabled={forceOpen}>
                        <Icon name="chevronRight" size={16} />
                      </button>
                    ) : (
                      <span className="tree-toggle" />
                    )}
                    <Icon name={categoryIcon(c)} size={18} />
                    <span>
                      {c.name}
                      <span className="sub">{[c.nameEn, children.length > 0 && t.children(children.length)].filter(Boolean).join(' · ')}</span>
                      <code className="sub">{c.slug}</code>
                    </span>
                  </div>
                </td>
                <td><TranslationPill item={c} /></td>
                <td>{c.productCount ?? '-'}</td>
                <td><span className={`pill ${c.isActive ? 'pill-success' : 'pill-neutral'}`}>{c.isActive ? t.active : t.inactive}</span></td>
                <td>
                  <div className="category-visibility">
                    <span className={`pill no-dot ${visible.menu ? 'pill-info' : 'pill-warning'}`} title={visible.menu ? undefined : t.reasons[visible.menuReason]}>
                      <Icon name={visible.menu ? 'eye' : 'eyeOff'} size={13} /> {visible.menu ? t.inMenu : t.offMenu}
                    </span>
                    {c.isFeatured && <span className={`pill no-dot ${visible.home ? 'pill-accent' : 'pill-neutral'}`} title={visible.home ? undefined : t.reasons[visible.homeReason]}><Icon name="home" size={13} /> {t.onHome}</span>}
                  </div>
                </td>
                <td>
                  <div className="row-actions">
                    {canOrder && <MoveButtons t={t} name={c.name} index={siblings.findIndex((x) => x._id === c._id)} total={siblings.length} busy={busy} onMove={(to) => onMove(c, to)} />}
                    {can('categories.create') && (
                      <button type="button" className="icon-btn" onClick={() => onAddChild(c)} aria-label={t.addChild(c.name)} title={t.addChild(c.name)}>
                        <Icon name="plus" size={17} />
                      </button>
                    )}
                    {canOpen && (
                      <button type="button" className="icon-btn" onClick={() => onEdit(c)} aria-label={t.edit(c.name)} title={t.edit(c.name)}>
                        <Icon name="edit" size={17} />
                      </button>
                    )}
                    {can('categories.delete') && (
                      <button type="button" className="icon-btn danger" onClick={() => onDelete(c)} aria-label={t.remove(c.name)} title={t.remove(c.name)}>
                        <Icon name="trash" size={17} />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
          {!rows.length && (
            <tr>
              <td colSpan="6" className="empty">{t.empty}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
};
export default CategoryTree;
