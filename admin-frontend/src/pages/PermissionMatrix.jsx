import { useMemo, useState } from 'react';
import Icon from '../components/Icon';
import { useConfirm, useToast } from '../context/UIContext';
import { useLanguage } from '../utils/i18n';

const LEVEL = { sensitive: 'pill-warning', security: 'pill-danger', admin: 'pill-neutral' };

/** მონიშვნა ნაწილობრივი მდგომარეობით (indeterminate მხოლოდ DOM თვისებაა) */
const Checkbox = ({ indeterminate = false, ...props }) => (
  <input
    type="checkbox"
    ref={(el) => {
      if (el) el.indeterminate = indeterminate;
    }}
    {...props}
  />
);

/**
 * უფლებების მატრიცა. selected: Set; დამოკიდებულებები (requires) მონიშვნისას ემატება, მოხსნისას დამოკიდებულიც იხსნება
 * გაფრთხილებით. იმავე წესებს სერვერი დამოუკიდებლად ამოწმებს.
 */
const PermissionMatrix = ({ modules, selected, onChange, readOnly, full }) => {
  const { lang, t } = useLanguage();
  const confirm = useConfirm();
  const toast = useToast();
  const [open, setOpen] = useState(() => new Set());
  const [query, setQuery] = useState('');
  const all = useMemo(() => new Map(modules.flatMap((m) => m.permissions.map((p) => [p.key, { ...p, moduleLabel: m }]))), [modules]);
  const label = (key) => `${all.get(key).moduleLabel[lang]}: ${all.get(key)[lang]}`;

  const collect = (keys, next) => {
    const result = new Set();
    const visit = (key) => {
      if (result.has(key)) return;
      result.add(key);
      next(key).forEach(visit);
    };
    keys.forEach(visit);
    return result;
  };
  const add = (keys) => {
    const wanted = collect(keys, (k) => all.get(k).requires);
    if ([...wanted].some((k) => !keys.includes(k) && !selected.has(k))) toast({ type: 'info', title: t.autoAdded, description: [...wanted].filter((k) => !keys.includes(k) && !selected.has(k)).map(label).join(', ') });
    onChange(new Set([...selected, ...wanted]));
  };
  const remove = async (keys) => {
    const dropped = collect(keys, (k) => [...selected].filter((s) => all.get(s)?.requires.includes(k)));
    const dependents = [...dropped].filter((k) => !keys.includes(k));
    if (dependents.length && !(await confirm({ title: t.dependentsTitle, message: t.dependentsText(dependents.map(label).join(', ')), confirmText: t.dependentsConfirm, cancelText: t.cancel, danger: false }))) return;
    onChange(new Set([...selected].filter((k) => !dropped.has(k))));
  };

  const q = query.trim().toLowerCase();
  const visible = modules
    .map((m) => ({ ...m, shown: m.permissions.filter((p) => !q || [m.ka, m.en, p.key, p.ka, p.en, p.descriptionKa, p.descriptionEn].some((v) => v.toLowerCase().includes(q))) }))
    .filter((m) => m.shown.length);
  const assignable = (m) => m.permissions.filter((p) => full || p.delegable);
  const total = modules.reduce((n, m) => n + assignable(m).length, 0);
  const toggleModule = (key) => setOpen((prev) => new Set(prev.has(key) ? [...prev].filter((k) => k !== key) : [...prev, key]));

  return (
    <section className="card card-pad permissions" aria-labelledby="permissions-title">
      <div className="permissions-head">
        <h2 id="permissions-title" className="card-title">{t.permissions} <span className="tab-count" aria-live="polite">{t.selected(selected.size, total)}</span></h2>
        <input className="input input-sm" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.permissionSearch} aria-label={t.permissionSearch} />
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpen(new Set(modules.map((m) => m.key)))}>{t.expandAll}</button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpen(new Set())}>{t.collapseAll}</button>
      </div>
      {visible.map((m) => {
        const list = assignable(m);
        const count = list.filter((p) => selected.has(p.key)).length;
        const expanded = Boolean(q) || open.has(m.key);
        const panel = `permissions-${m.key}`;
        return (
          <div key={m.key} className="permission-module">
            <div className="permission-module-head">
              {!readOnly && (
                <Checkbox
                  checked={list.length > 0 && count === list.length}
                  indeterminate={count > 0 && count < list.length}
                  disabled={!list.length}
                  onChange={() => (count === list.length ? remove : add)(list.map((p) => p.key))}
                  aria-label={`${m[lang]}: ${count === list.length ? t.clear : t.selectAll}`}
                />
              )}
              <button type="button" className="permission-toggle" aria-expanded={expanded} aria-controls={panel} onClick={() => toggleModule(m.key)}>
                <Icon name={expanded ? 'chevronDown' : 'chevronRight'} size={16} />
                <strong>{m[lang]}</strong>
                <span className="tab-count">{count} / {list.length}</span>
              </button>
              {!readOnly && expanded && list.length > 0 && (
                <span className="permission-bulk">
                  <button type="button" className="link" disabled={count === list.length} onClick={() => add(list.map((p) => p.key))}>{t.selectAll}</button>
                  <button type="button" className="link" disabled={!count} onClick={() => remove(list.map((p) => p.key))}>{t.clear}</button>
                </span>
              )}
            </div>
            {expanded && (
              <ul id={panel}>
                {m.shown.map((p) => {
                  const locked = readOnly || !p.delegable;
                  const requires = p.requires.map(label).join(', ');
                  return (
                    <li key={p.key}>
                      <label className={`check ${locked ? 'locked' : ''}`}>
                        <Checkbox checked={selected.has(p.key)} disabled={locked} onChange={(e) => (e.target.checked ? add : remove)([p.key])} aria-describedby={`${p.key}-hint`} />
                        <span>
                          <span className="permission-name">
                            <strong>{p[lang]}</strong> <code>{p.key}</code>
                            {LEVEL[p.level] && <span className={`pill no-dot ${LEVEL[p.level]}`}>{p.level === 'admin' ? t.adminOnly : t[p.level]}</span>}
                          </span>
                          <small id={`${p.key}-hint`} className="muted">{[lang === 'en' ? p.descriptionEn : p.descriptionKa, requires && `${t.requires}: ${requires}`].filter(Boolean).join(' · ')}</small>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
      {!visible.length && <p className="muted">{t.notFound}</p>}
    </section>
  );
};
export default PermissionMatrix;
