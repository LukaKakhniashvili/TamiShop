import { useCallback, useEffect, useRef, useState } from 'react';
import { useBlocker, useSearchParams } from 'react-router-dom';
import api, { errorText } from '../api/axios';
import Icon from '../components/Icon';
import LoadError from '../components/LoadError';
import { Alert, Field, Loader, Pagination, Submit } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useConfirm, useConfirmAction, useToast } from '../context/UIContext';
import { useRequest } from '../hooks/useRequest';
import { longDateTime, shortDate } from '../utils/date';
import { roleName, useLanguage } from '../utils/i18n';
import { Toggle } from './fields';
import PermissionMatrix from './PermissionMatrix';

const person = (p) => (p ? `${p.firstName} ${p.lastName || ''}`.trim() : '');
const RoleStatus = ({ active }) => {
  const { t } = useLanguage();
  return <span className={`pill ${active ? 'pill-success' : 'pill-neutral'}`}>{active ? t.active : t.inactive}</span>;
};
const RoleType = ({ role }) => {
  const { t } = useLanguage();
  if (role.isProtected) return <span className="pill no-dot pill-accent"><Icon name="lock" size={12} /> {t.protected}</span>;
  return <span className={`pill no-dot ${role.isSystem ? 'pill-info' : 'pill-neutral'}`}>{role.isSystem ? t.system : t.custom}</span>;
};
const LanguageButton = () => {
  const { t, toggle } = useLanguage();
  return <button type="button" className="btn btn-ghost" onClick={toggle}>{t.language}</button>;
};

/** დუბლირება, გააქტიურება, დეაქტივაცია, წაშლა — სიიდანაც და როლის გვერდიდანაც */
const useRoleActions = () => {
  const { t, lang } = useLanguage();
  const { can } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const confirmAction = useConfirmAction();
  const [busy, setBusy] = useState(false);
  /** level სერვერიდან მოდის (role.confirmations) */
  const run = async (request, options, title, description) => {
    setBusy(true);
    try {
      const response = await confirmAction(request, { cancelText: t.cancel, lang, ...options });
      if (response) toast({ title, description });
      return response?.data || null;
    } catch (err) {
      toast({ type: 'error', title: errorText(err) });
      return null;
    } finally {
      setBusy(false);
    }
  };
  const setActive = (role, isActive) =>
    run(
      (stepUp) => api.put(`/role-status-update/${role._id}`, { isActive, stepUp }),
      isActive
        ? { level: role.confirmations.activate, title: t.activate, message: `${roleName(role, lang)}. ${t.stepUpWarning}`, confirmText: t.activate, danger: false }
        : { level: role.confirmations.deactivate, title: t.deactivate, message: t.deactivateText(roleName(role, lang), role.staffCount), confirmText: t.deactivate },
      isActive ? t.activated : t.deactivated
    );
  const duplicate = (role) =>
    run((stepUp) => api.post(`/role-duplicate/${role._id}`, { stepUp }), { level: role.confirmations.duplicate, title: t.duplicate, message: `${roleName(role, lang)}. ${t.stepUpWarning}`, confirmText: t.duplicate, danger: false }, t.duplicated, t.duplicatedText);
  const remove = async (role) => {
    if (role.staffCount) {
      await confirm({ title: t.cannotRemove, message: t.assignedText(role.staffCount), confirmText: t.understood, cancelText: t.cancel, danger: false, lang });
      return null;
    }
    return run((stepUp) => api.delete(`/role-delete/${role._id}`, { data: { stepUp } }), { level: role.confirmations.delete, title: t.remove, message: t.removeText(roleName(role, lang)), confirmText: t.remove }, t.removed);
  };
  const allowed = (role) => ({
    edit: !role.isProtected && can('roles.update'),
    duplicate: can('roles.create'),
    activate: !role.isProtected && !role.isActive && can('roles.activate'),
    deactivate: !role.isProtected && role.isActive && can('roles.deactivate'),
    remove: !role.isProtected && can('roles.delete'),
  });
  return { busy, setActive, duplicate, remove, allowed };
};

/** შეუნახავი ცვლილებების გაფრთხილება: ბმული, „უკან“ ღილაკი, ჩანართის დახურვა */
const useUnsavedWarning = (dirty) => {
  const { t } = useLanguage();
  const confirm = useConfirm();
  const ref = useRef(dirty);
  ref.current = dirty;
  const blocker = useBlocker(useCallback(() => ref.current, []));
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    confirm({ title: t.unsaved, message: t.unsavedText, confirmText: t.leave, cancelText: t.stay }).then((ok) => (ok ? blocker.proceed() : blocker.reset()));
  }, [blocker.state]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  return ref;
};

const BLANK = { name: '', nameEn: '', key: '', description: '', isActive: false, permissions: [] };
const toForm = (role) => ({ name: role.name, nameEn: role.nameEn || '', key: role.key, description: role.description || '', isActive: role.isActive, permissions: role.permissions });
const signature = (form) => JSON.stringify({ ...form, permissions: [...form.permissions].sort() });

const RoleForm = ({ role, modules, onBack, onOpen, onReload }) => {
  const { t, lang } = useLanguage();
  const { can } = useAuth();
  const toast = useToast();
  const actions = useRoleActions();
  const confirmAction = useConfirmAction();
  const initial = role ? toForm(role) : BLANK;
  const [form, setForm] = useState(initial);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const allowed = role ? actions.allowed(role) : {};
  const readOnly = role ? !allowed.edit : false;
  const dirty = !readOnly && signature(form) !== signature(initial);
  const dirtyRef = useUnsavedWarning(dirty);
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const input = (key, props) => <input className="input" value={form[key]} onChange={(e) => set(key)(e.target.value)} disabled={readOnly} {...props} />;

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const { key, isActive, ...fields } = form;
    const request = (stepUp) =>
      role ? api.put(`/role-update/${role._id}`, { ...fields, version: role.version, stepUp }) : api.post('/role-create', { ...fields, isActive, ...(key.trim() ? { key: key.trim() } : {}), stepUp });
    try {
      const response = await confirmAction(request, { level: 'none', title: role ? t.edit : t.add, message: `${form.name.trim()}. ${t.stepUpWarning}`, confirmText: t.save, cancelText: t.cancel, danger: false, lang });
      if (response) {
        dirtyRef.current = false;
        toast({ title: role ? t.saved : t.createdDone, description: response.data.name });
        if (role) onReload();
        else onOpen(response.data._id);
        return;
      }
    } catch (err) {
      setError(err);
    }
    setSaving(false);
  };
  const act = async (action) => {
    const data = await action();
    if (data) onReload();
  };
  const cancel = () => (role ? setForm(initial) : onBack());

  return (
    <form onSubmit={submit} className="role-editor">
      <div className="admin-head">
        <div>
          <button type="button" className="link" onClick={onBack}><Icon name="arrowLeft" size={15} /> {t.back}</button>
          <h1>{role ? roleName(role, lang) : t.add}</h1>
          {role && <p className="role-badges"><code>{role.key}</code> <RoleType role={role} /> <RoleStatus active={role.isActive} /></p>}
        </div>
        <div className="form-actions">
          <LanguageButton />
          {allowed.duplicate && <button type="button" className="btn" disabled={actions.busy} onClick={async () => { const copy = await actions.duplicate(role); if (copy) onOpen(copy._id); }}><Icon name="copy" size={16} /> {t.duplicate}</button>}
          {allowed.activate && <button type="button" className="btn" disabled={actions.busy || dirty} onClick={() => act(() => actions.setActive(role, true))}><Icon name="play" size={16} /> {t.activate}</button>}
          {allowed.deactivate && <button type="button" className="btn" disabled={actions.busy || dirty} onClick={() => act(() => actions.setActive(role, false))}><Icon name="pause" size={16} /> {t.deactivate}</button>}
          {allowed.remove && <button type="button" className="btn btn-danger" disabled={actions.busy} onClick={async () => { if (await actions.remove(role)) { dirtyRef.current = false; onBack(); } }}><Icon name="trash" size={16} /> {t.remove}</button>}
        </div>
      </div>
      {error && (
        <Alert>
          {errorText(error)}{' '}
          {error.response?.data?.code === 'ROLE_CONFLICT' && <button type="button" className="link" onClick={() => { dirtyRef.current = false; onReload(); }}>{t.reload}</button>}
        </Alert>
      )}
      {role?.isProtected ? <Alert type="info">{t.protectedText}</Alert> : readOnly && <Alert type="info">{t.readOnlyText}</Alert>}
      {role && !role.isActive && <Alert type="warning">{t.inactiveText}</Alert>}
      <div className="role-grid">
        <div className="form-stack">
          <section className="card card-pad form-stack">
            <h2 className="card-title">{t.info}</h2>
            <Field label={t.name} required>{input('name', { required: true, maxLength: 60, autoFocus: !role })}</Field>
            <Field label={t.nameEn} hint={t.nameEnHint}>{input('nameEn', { maxLength: 60 })}</Field>
            {!role && <Field label={t.key} hint={t.keyHint}>{input('key', { maxLength: 40, pattern: '[a-z][a-z0-9\\-]{1,39}', spellCheck: false })}</Field>}
            <Field label={t.description}>
              <textarea className="textarea" rows={3} maxLength={300} value={form.description} onChange={(e) => set('description')(e.target.value)} disabled={readOnly} />
            </Field>
            {!role && <Toggle checked={form.isActive} onChange={set('isActive')}>{t.active}</Toggle>}
            {!role && <p className="field-hint">{t.newInactive}</p>}
            {role && (
              <dl className="summary-details">
                <div><dt>{t.created}</dt><dd>{longDateTime(role.createdAt)}{role.createdBy && <span className="sub muted"> · {person(role.createdBy)}</span>}</dd></div>
                <div><dt>{t.updated}</dt><dd>{longDateTime(role.updatedAt)}{role.updatedBy && <span className="sub muted"> · {person(role.updatedBy)}</span>}</dd></div>
              </dl>
            )}
          </section>
          {role && (
            <section className="card card-pad">
              <h2 className="card-title">{t.employees} <span className="tab-count">{role.staffCount}</span></h2>
              <ul className="role-staff">
                {(role.staff || []).map((s) => (
                  <li key={s._id}>
                    <span><strong>{person(s)}</strong><small className="muted">{s.email}</small></span>
                    <RoleStatus active={s.isActive} />
                  </li>
                ))}
                {!role.staffCount && <li className="muted">{t.noEmployees}</li>}
                {!role.staff && role.staffCount > 0 && <li className="muted">{t.employeesHidden(role.staffCount)}</li>}
              </ul>
            </section>
          )}
        </div>
        <div className="form-stack">
          {!role && !form.permissions.length && <Alert type="info">{t.noPermissions}</Alert>}
          <PermissionMatrix modules={modules} selected={new Set(form.permissions)} onChange={(next) => set('permissions')([...next])} readOnly={readOnly || !can('roles.permissions.manage')} full={role?.isProtected} />
        </div>
      </div>
      {!readOnly && (
        <div className={`role-save ${dirty ? 'dirty' : ''}`}>
          <span role="status">{dirty ? t.unsavedBar : ''}</span>
          <button type="button" className="btn" onClick={cancel} disabled={saving || (role && !dirty)}>{t.cancel}</button>
          <Submit loading={saving} className="btn-primary" disabled={saving || !dirty || !form.name.trim()}>{t.save}</Submit>
        </div>
      )}
    </form>
  );
};

const RoleEditor = ({ id, ...props }) => {
  const [attempt, setAttempt] = useState(0);
  const registry = useRequest((signal) => api.get('/permission-list', { signal }).then((r) => r.data));
  const { data: role, error, reload } = useRequest((signal) => api.get(`/role-details/${id}`, { signal }).then((r) => r.data), id === 'new' ? null : `${id}:${attempt}`);
  const failure = registry.error || error;
  if (failure) return <LoadError error={failure} reload={registry.error ? registry.reload : reload} />;
  if (!registry.data || (id !== 'new' && !role)) return <Loader />;
  return <RoleForm key={role ? `${role._id}:${role.version}:${attempt}` : 'new'} role={role} modules={registry.data.modules} onReload={() => setAttempt((n) => n + 1)} {...props} />;
};

const EMPTY = { search: '', status: '', type: '' };
const RoleList = ({ onOpen }) => {
  const { t, lang } = useLanguage();
  const { can } = useAuth();
  const actions = useRoleActions();
  const [filters, setFilters] = useState(EMPTY);
  const [query, setQuery] = useState(EMPTY);
  const [page, setPage] = useState(1);
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(filters);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [filters]);
  const { data, error, reload } = useRequest((signal) => api.get('/role-list', { params: { ...query, page }, signal }).then((r) => r.data), JSON.stringify([query, page]), { keep: true });
  if (error) return <LoadError error={error} reload={reload} />;
  const setFilter = (key) => (e) => setFilters({ ...filters, [key]: e.target.value });
  const act = async (action) => (await action()) && reload();
  const button = (icon, label, onClick, className = '') => <button type="button" className={`icon-btn ${className}`} title={label} aria-label={label} onClick={onClick} disabled={actions.busy}><Icon name={icon} size={17} /></button>;
  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>{t.title}</h1>
          <p>{t.subtitle}</p>
        </div>
        <div className="form-actions">
          <LanguageButton />
          {can('roles.create') && <button type="button" className="btn btn-primary" onClick={() => onOpen('new')}><Icon name="plus" size={18} /> {t.add}</button>}
        </div>
      </div>
      <div className="card filters">
        <div className="filters-grid">
          <Field label={t.search}><input className="input input-sm" type="search" placeholder={t.searchHint} value={filters.search} onChange={setFilter('search')} /></Field>
          <Field label={t.status}>
            <select className="select input-sm" value={filters.status} onChange={setFilter('status')}>
              <option value="">{t.all}</option>
              <option value="active">{t.active}</option>
              <option value="inactive">{t.inactive}</option>
            </select>
          </Field>
          <Field label={t.type}>
            <select className="select input-sm" value={filters.type} onChange={setFilter('type')}>
              <option value="">{t.all}</option>
              <option value="system">{t.system}</option>
              <option value="custom">{t.custom}</option>
            </select>
          </Field>
        </div>
      </div>
      {!data ? (
        <Loader />
      ) : (
        <div className="table-wrap">
          <table className="table roles-table">
            <thead>
              <tr>
                <th>{t.name}</th><th>{t.permissions}</th><th>{t.employees}</th><th>{t.type}</th><th>{t.status}</th><th>{t.created}<br />{t.updated}</th><th className="right">{t.actions}</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((r) => {
                const allowed = actions.allowed(r);
                return (
                  <tr key={r._id} className="clickable" onClick={(e) => !e.target.closest('button') && onOpen(r._id)}>
                    <td>
                      <button type="button" className="row-link strong" onClick={() => onOpen(r._id)}>{roleName(r, lang)}</button>
                      <code className="sub">{r.key}</code>
                      {r.description && <span className="sub role-description">{r.description}</span>}
                    </td>
                    <td>{r.permissionCount}</td>
                    <td>{r.staffCount}</td>
                    <td><RoleType role={r} /></td>
                    <td><RoleStatus active={r.isActive} /></td>
                    <td className="nowrap muted">{shortDate(r.createdAt)}<span className="sub">{shortDate(r.updatedAt)}</span></td>
                    <td>
                      <div className="row-actions">
                        {button(allowed.edit ? 'edit' : 'eye', allowed.edit ? t.edit : t.view, () => onOpen(r._id))}
                        {allowed.duplicate && button('copy', t.duplicate, () => act(() => actions.duplicate(r)))}
                        {allowed.activate && button('play', t.activate, () => act(() => actions.setActive(r, true)))}
                        {allowed.deactivate && button('pause', t.deactivate, () => act(() => actions.setActive(r, false)))}
                        {allowed.remove && button('trash', t.remove, () => act(() => actions.remove(r)), 'danger')}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!data.items.length && <tr><td colSpan="7" className="empty">{t.empty}</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pagination page={page} totalPages={data.pages} onChange={setPage} />}
    </div>
  );
};

/** /roles — სია; /roles?role=<id> — როლი და მისი უფლებები; /roles?role=new — ახალი */
const Roles = () => {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const id = params.get('role');
  const onOpen = (role) => setParams({ role });
  if (id && (id !== 'new' || can('roles.create'))) return <RoleEditor key={id} id={id} onOpen={onOpen} onBack={() => setParams({})} />;
  return <RoleList onOpen={onOpen} />;
};
export default Roles;
