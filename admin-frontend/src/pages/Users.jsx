import { useState } from 'react';
import api, { errorText } from '../api/axios';
import { MfaConfirmation, strongest } from '../components/Confirmation';
import Icon from '../components/Icon';
import LoadError from '../components/LoadError';
import Overlay from '../components/Overlay';
import { Alert, Field, Loader, PasswordInput, Submit, getInitials } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useConfirmAction, useToast } from '../context/UIContext';
import { useRequest } from '../hooks/useRequest';
import { actionLabel } from '../utils/auditLabels';
import { longDateTime } from '../utils/date';
import { roleName, tr } from '../utils/i18n';
import { passwordHint, generatePassword, isStrongPassword } from '../utils/password';
import { Toggle } from './fields';

const EMPTY = { firstName: '', lastName: '', email: '', password: '', roleId: '', isActive: true };
const adminWarning = () => tr('ადმინისტრატორს ყველა უფლება აქვს: თანამშრომლების, როლებისა და უსაფრთხოების მართვის ჩათვლით. მიანიჭეთ მხოლოდ სანდო პირს.', 'An administrator has every permission, including managing staff, roles and security. Assign it only to a trusted person.');
const securityWarning = () => tr('როლი მგრძნობიარე უფლებებს შეიცავს: მონაცემების ექსპორტი, აუდიტი ან ანგარიშების მართვა.', 'The role contains sensitive permissions: data export, audit log or account management.');
const warningFor = (role) => (role?.isProtected ? adminWarning() : role?.confirmations?.assign === 'password' ? securityWarning() : '');

const RolePill = ({ role }) => (
  <>
    <span className={`pill no-dot ${!role ? 'pill-neutral' : role.isProtected ? 'pill-accent' : 'pill-info'}`}>{role ? roleName(role) : tr('როლი არ აქვს', 'No role')}</span>
    {role && (role.isDeleted || !role.isActive) && <span className="sub">{role.isDeleted ? tr('როლი წაშლილია', 'The role was deleted') : tr('როლი არააქტიურია', 'The role is inactive')}{tr(' - წვდომა არ აქვს', ' - no access')}</span>}
  </>
);
/** მინიჭება მხოლოდ აქტიურ როლზეა შესაძლებელი; მიმდინარე გათიშული როლი ჩანს, მაგრამ ხელახლა ვერ აირჩევა */
const RoleSelect = ({ roles, current, value, ...props }) => (
  <select className="select" value={value} {...props}>
    {!value && <option value="" disabled>{tr('აირჩიეთ როლი', 'Select a role')}</option>}
    {current && !roles.some((r) => r._id === current._id) && <option value={current._id} disabled>{roleName(current)}{tr(' (არააქტიური)', ' (inactive)')}</option>}
    {roles.map((r) => <option key={r._id} value={r._id}>{roleName(r)}</option>)}
  </select>
);

const StaffForm = ({ staff, roles, onSaved, onClose }) => {
  const { can } = useAuth();
  const confirmAction = useConfirmAction();
  const [form, setForm] = useState(staff ? { firstName: staff.firstName, lastName: staff.lastName, email: staff.email } : { ...EMPTY, isActive: can('staff.activate') });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const input = (name, props) => <input className="input" value={form[name]} onChange={(e) => setForm({ ...form, [name]: e.target.value })} {...props} />;
  const role = roles.find((r) => r._id === form.roleId);
  const submit = async (e) => {
    e.preventDefault();
    if (!staff && !isStrongPassword(form.password)) return setError(passwordHint());
    setSaving(true);
    setError('');
    try {
      const saved = await confirmAction((stepUp) => (staff ? api.put(`/admin-user-update/${staff._id}`, { ...form, stepUp }) : api.post('/admin-user-create', { ...form, stepUp })), {
        level: 'none',
        danger: false,
        title: staff ? tr('ელ. ფოსტის შეცვლა', 'Change email') : tr('თანამშრომლის დამატება', 'Add staff member'),
        message: staff ? tr(`${staff.email} → ${form.email}. ახალი მისამართით შედიან და მასზე მიდის 2FA-ს ჩართვის კოდი.`, `${staff.email} → ${form.email}. This address will be used to sign in and to receive the 2FA setup code.`) : `${form.email} - ${roleName(role)}. ${warningFor(role)}`,
      });
      if (!saved) return setSaving(false);
      onSaved(staff ? tr('თანამშრომელი განახლდა', 'Staff member updated') : tr('თანამშრომელი დაემატა', 'Staff member added'), form.email);
    } catch (err) {
      setError(errorText(err));
      setSaving(false);
    }
    return undefined;
  };
  return (
    <Overlay open onClose={onClose} side="center" title={staff ? tr('თანამშრომლის რედაქტირება', 'Edit staff member') : tr('ახალი თანამშრომელი', 'New staff member')}>
      <form className="form-stack" onSubmit={submit}>
        <Alert>{error}</Alert>
        <div className="form-grid">
          <Field label={tr('სახელი', 'First name')} required>{input('firstName', { required: true, maxLength: 100 })}</Field>
          <Field label={tr('გვარი', 'Last name')}>{input('lastName', { maxLength: 100 })}</Field>
          <Field label={tr('ელ. ფოსტა', 'Email')} required className="span-2">{input('email', { type: 'email', required: true })}</Field>
        </div>
        {!staff && (
          <>
            <Field label={tr('დროებითი პაროლი', 'Temporary password')} required hint={tr(`${passwordHint()}. პირველი შესვლისას თანამშრომელი შეცვლის.`, `${passwordHint()}. The person changes it at the first sign-in.`)}>
              <div className="input-row">
                <PasswordInput value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" required />
                <button type="button" className="btn" onClick={() => setForm({ ...form, password: generatePassword() })}>{tr('გენერირება', 'Generate')}</button>
              </div>
            </Field>
            <Field label={tr('როლი', 'Role')} required>
              <RoleSelect roles={roles} value={form.roleId} onChange={(e) => setForm({ ...form, roleId: e.target.value })} required />
            </Field>
            {role?.isProtected && <Alert type="warning">{adminWarning()}</Alert>}
            <Toggle checked={form.isActive} onChange={(isActive) => setForm({ ...form, isActive })} disabled={!can('staff.activate')}>{tr('ანგარიში აქტიურია', 'The account is active')}</Toggle>
          </>
        )}
        <Submit loading={saving} className="btn-primary">{staff ? tr('შენახვა', 'Save') : tr('დამატება', 'Add')}</Submit>
      </form>
    </Overlay>
  );
};

const OneTimeSecret = ({ title, hint, value, email, onClose }) => {
  const toast = useToast();
  const copy = () => navigator.clipboard.writeText(value).then(() => toast({ title: tr('დაკოპირდა', 'Copied') }), () => toast({ type: 'error', title: tr('ვერ დაკოპირდა - მონიშნეთ ხელით', 'Could not copy - select it manually') }));
  return (
    <Overlay open onClose={onClose} side="center" title={title}>
      <div className="form-stack">
        <Alert type="warning">{hint}</Alert>
        <p className="muted">{email}</p>
        <div className="input-row">
          <input className="input temporary-password" value={value} readOnly onFocus={(e) => e.target.select()} aria-label={title} />
          <button type="button" className="btn btn-primary" onClick={copy}>{tr('კოპირება', 'Copy')}</button>
        </div>
      </div>
    </Overlay>
  );
};

/** ორეტაპიანი ავტორიზაციის განულება: მიზეზი და ადმინისტრატორის ხელახალი დადასტურება */
const ResetMfa = ({ staff, onReset, onClose }) => {
  const [reason, setReason] = useState('');
  return (
    <Overlay open onClose={onClose} side="center" title={tr('ორეტაპიანი ავტორიზაციის განულება', 'Reset two-factor authentication')}>
      <MfaConfirmation submitText={tr('განულება', 'Reset')} onCancel={onClose} onConfirm={async (form) => onReset((await api.post(`/admin-user-mfa-reset/${staff._id}`, { ...form, reason })).data.enrollmentCode)}>
        <Alert type="warning">{tr('ჯერ დარწმუნდით, რომ მოთხოვნა ნამდვილად ', 'First make sure the request really comes from ')}{staff.email}{tr('-ისგანაა. მისი სესიები, სანდო მოწყობილობები და აღდგენის კოდები გაუქმდება.', '. Their sessions, trusted devices and recovery codes will be cancelled.')}</Alert>
        <Field label={tr('მიზეზი', 'Reason')} required hint={tr('ინახება აუდიტში', 'Kept in the audit log')}><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} /></Field>
      </MfaConfirmation>
    </Overlay>
  );
};

const StaffModal = ({ id, roles, onClose, onChanged, onEdit }) => {
  const { staff: me, can } = useAuth();
  const toast = useToast();
  const confirmAction = useConfirmAction();
  const [busy, setBusy] = useState(false);
  const [secret, setSecret] = useState(null); // { title, hint, value } — ერთხელ ნაჩვენები
  const [resettingMfa, setResettingMfa] = useState(false);
  const { data: s, error, reload } = useRequest((signal) => api.get(`/admin-user-details/${id}`, { signal }).then((r) => r.data), id, { keep: true });
  const own = me._id === id;

  /** level სერვერიდან მოდის (s.confirmations) */
  const run = async (request, title, options) => {
    setBusy(true);
    try {
      const response = await confirmAction(request, options);
      if (!response) return null; // გაუქმდა
      const { data } = response;
      if (title) toast({ title, description: s.email });
      reload();
      onChanged();
      return data;
    } catch (err) {
      toast({ type: 'error', title: errorText(err) });
      return null;
    } finally {
      setBusy(false);
    }
  };
  const { confirmations: level } = s || {};
  const setRole = (role) =>
    run((stepUp) => api.put(`/admin-user-role-update/${id}`, { roleId: role._id, stepUp }), tr('როლი შეიცვალა', 'Role changed'), {
      level: strongest(level.roleChange, role.confirmations.assign),
      title: tr('როლის შეცვლა', 'Change role'),
      message: tr(`${s.email}: ${roleName(s.role)} → ${roleName(role)}. ცვლილება მაშინვე ამოქმედდება. ${s.role?.isProtected ? tr('თანამშრომელი ადმინისტრატორის ყველა უფლებას დაკარგავს.', 'The person will lose all administrator permissions.') : warningFor(role)}`, `${s.email}: ${roleName(s.role)} → ${roleName(role)}. The change takes effect immediately. ${s.role?.isProtected ? tr('თანამშრომელი ადმინისტრატორის ყველა უფლებას დაკარგავს.', 'The person will lose all administrator permissions.') : warningFor(role)}`),
      confirmText: tr('შეცვლა', 'Change'),
      danger: Boolean(role.isProtected || s.role?.isProtected),
    });
  const setActive = (isActive) =>
    run((stepUp) => api.put(`/admin-user-status-update/${id}`, { isActive, stepUp }), isActive ? tr('ანგარიში გააქტიურდა', 'Account activated') : tr('ანგარიში გაითიშა', 'Account deactivated'), {
      level: isActive ? level.activate : level.deactivate,
      title: isActive ? tr('ანგარიშის გააქტიურება', 'Activate account') : tr('ანგარიშის გათიშვა', 'Deactivate account'),
      message: isActive ? tr(`${s.email} კვლავ მიიღებს როლის ყველა უფლებას: ${roleName(s.role)}.`, `${s.email} will again have every permission of the role: ${roleName(s.role)}.`) : tr(`${s.email} მაშინვე დაკარგავს წვდომას. სესიები და სანდო მოწყობილობები გაუქმდება.`, `${s.email} will lose access immediately. Sessions and trusted devices will be cancelled.`),
      confirmText: isActive ? tr('გააქტიურება', 'Activate') : tr('გათიშვა', 'Deactivate'),
      danger: !isActive,
    });
  const reset = async () => {
    const data = await run((stepUp) => api.post(`/admin-user-password-reset/${id}`, { stepUp }), '', { level: level.passwordReset, title: tr('პაროლის განულება', 'Reset password'), message: tr(`${s.email}: მიმდინარე პაროლი, სესიები და სანდო მოწყობილობები გაუქმდება; მიიღებთ დროებით პაროლს.`, `${s.email}: the current password, sessions and trusted devices will be cancelled; you will get a temporary password.`), confirmText: tr('განულება', 'Reset') });
    if (data) setSecret({ title: tr('დროებითი პაროლი', 'Temporary password'), hint: tr('პაროლი მხოლოდ ახლა ჩანს. გადაეცით თანამშრომელს უსაფრთხო გზით - პირველი შესვლისას შეცვლის.', 'The password is shown only now. Give it to the person in a safe way - they change it at the first sign-in.'), value: data.temporaryPassword });
  };
  const expire = () => run(() => api.put(`/admin-user-password-expire/${id}`), tr('პაროლის შეცვლა მოეთხოვება', 'A password change will be required'), { level: level.passwordExpire, title: tr('პაროლის შეცვლის მოთხოვნა', 'Require password change'), message: tr(`${s.email} პანელს ვეღარ გამოიყენებს, სანამ პაროლს არ შეცვლის.`, `${s.email} cannot use the panel until they change the password.`), confirmText: tr('მოთხოვნა', 'Require'), danger: false });
  const revokeSessions = () => run((stepUp) => api.post(`/admin-user-sessions-revoke/${id}`, { stepUp }), tr('სესიები დასრულდა', 'Sessions ended'), { level: level.sessionsRevoke, title: tr('სესიების დასრულება', 'End sessions'), message: tr(`${s.email} ყველა მოწყობილობაზე გამოვა სისტემიდან.`, `${s.email} will be signed out on every device.`), confirmText: tr('დასრულება', 'End') });
  const remove = async () => {
    const done = await run((stepUp) => api.delete(`/admin-user-delete/${id}`, { data: { stepUp } }), tr('თანამშრომელი წაიშალა', 'Staff member deleted'), { level: level.delete, title: tr('თანამშრომლის წაშლა', 'Delete staff member'), message: tr(`ნამდვილად გსურთ ${s.email}-ის წაშლა? დროებით შესაზღუდად საკმარისია გათიშვა.`, `Delete ${s.email}? To restrict access temporarily, deactivating is enough.`), confirmText: tr('წაშლა', 'Delete') });
    if (done) onClose();
  };
  if (secret) return <OneTimeSecret {...secret} email={s.email} onClose={() => setSecret(null)} />;
  if (resettingMfa) {
    const done = (value) => {
      setResettingMfa(false);
      setSecret({ title: tr('ერთჯერადი კოდი', 'One-time code'), hint: tr('კოდი მხოლოდ ახლა ჩანს და 24 საათი მოქმედებს. გადაეცით უსაფრთხო გზით: პაროლის შემდეგ მით ახალ Authenticator-ს ჩართავს.', 'The code is shown only now and works for 24 hours. Give it to the person in a safe way: after the password they use it to turn on a new authenticator.'), value });
      reload();
      onChanged();
    };
    return <ResetMfa staff={s} onReset={done} onClose={() => setResettingMfa(false)} />;
  }
  return (
    <Overlay open onClose={onClose} side="center" className="staff-modal" title={tr('თანამშრომელი', 'Staff member')}>
      {error ? (
        <LoadError error={error} reload={reload} />
      ) : !s ? (
        <Loader />
      ) : (
        <div className="form-stack">
          <dl className="summary-details">
            <div><dt>{tr('სახელი და გვარი', 'Full name')}</dt><dd>{s.firstName} {s.lastName}</dd></div>
            <div><dt>{tr('ელ. ფოსტა', 'Email')}</dt><dd>{s.email}</dd></div>
            <div><dt>ID</dt><dd><code>{s._id}</code></dd></div>
            <div><dt>{tr('ბოლო შესვლა', 'Last sign-in')}</dt><dd>{s.lastLoginAt ? longDateTime(s.lastLoginAt) : tr('ჯერ არ შესულა', 'Has not signed in yet')}</dd></div>
            <div><dt>{tr('შექმნილია', 'Created')}</dt><dd>{longDateTime(s.createdAt)}</dd></div>
            <div><dt>{tr('აქტიური სესიები', 'Active sessions')}</dt><dd>{s.sessions.length}</dd></div>
            <div><dt>{tr('ორეტაპიანი ავტორიზაცია', 'Two-factor authentication')}</dt><dd>{s.mfaEnabled ? tr(`ჩართულია · სანდო მოწყობილობა: ${s.trustedDevices}`, `On · trusted devices: ${s.trustedDevices}`) : tr('ჩაირთვება მომდევნო შესვლისას', 'Will be turned on at the next sign-in')}</dd></div>
          </dl>
          {!own && s.role && (s.role.isDeleted || !s.role.isActive) && <Alert type="warning">{tr('როლი არააქტიურია: თანამშრომელს პანელზე წვდომა არ აქვს, სანამ როლი არ გააქტიურდება ან არ შეიცვლება.', 'The role is inactive: the person has no panel access until the role is activated or changed.')}</Alert>}
          {s.mustChangePassword && <Alert type="info">{tr('მომდევნო შესვლისას პაროლის შეცვლა მოეთხოვება.', 'A password change will be required at the next sign-in.')}</Alert>}
          {own ? (
            <Alert type="info">{tr('ეს თქვენი ანგარიშია: როლს, სტატუსს და წაშლას სხვა ადმინისტრატორი მართავს, პაროლს - თქვენი პროფილიდან ცვლით.', 'This is your account: another administrator manages its role, status and deletion; you change the password in your profile.')}</Alert>
          ) : (
            <div className="staff-controls">
              {can('staff.role.assign') && roles ? (
              <Field label={tr('როლი', 'Role')}>
                <RoleSelect roles={roles} current={s.role} value={s.role?._id || ''} onChange={(e) => setRole(roles.find((r) => r._id === e.target.value))} disabled={busy} />
              </Field>
              ) : <div><RolePill role={s.role} /></div>}
              <Toggle checked={s.isActive} onChange={setActive} disabled={busy || !can(s.isActive ? 'staff.deactivate' : 'staff.activate')}>{tr('ანგარიში აქტიურია', 'The account is active')}</Toggle>
            </div>
          )}
          <div className="form-actions">
            {can('staff.update') && <button type="button" className="btn btn-sm" onClick={() => onEdit(s)}><Icon name="edit" size={15} />{tr(' რედაქტირება', ' Edit')}</button>}
            {!own && (
              <>
                {can('staff.password.reset') && <button type="button" className="btn btn-sm" onClick={reset} disabled={busy}><Icon name="lock" size={15} />{tr(' პაროლის განულება', ' Reset password')}</button>}
                {can('staff.mfa.reset') && <button type="button" className="btn btn-sm" onClick={() => setResettingMfa(true)} disabled={busy}><Icon name="shield" size={15} />{tr(' 2FA-ს განულება', ' Reset 2FA')}</button>}
                {can('staff.password.reset') && !s.mustChangePassword && <button type="button" className="btn btn-sm" onClick={expire} disabled={busy}>{tr('პაროლის შეცვლის მოთხოვნა', 'Require password change')}</button>}
                {can('staff.sessions.revoke') && <button type="button" className="btn btn-sm" onClick={revokeSessions} disabled={busy || !s.sessions.length}><Icon name="logout" size={15} />{tr(' სესიების დასრულება', ' End sessions')}</button>}
                {can('staff.delete') && <button type="button" className="btn btn-sm btn-danger" onClick={remove} disabled={busy}><Icon name="trash" size={15} />{tr(' წაშლა', ' Delete')}</button>}
              </>
            )}
          </div>
          {s.activity && <h3 className="card-title">{tr('ბოლო მოქმედებები', 'Recent actions')}</h3>}
          {s.activity && <ul className="activity">
            {s.activity.map((a) => (
              <li key={a._id}>
                <span>{actionLabel(a.action)}</span>
                <small className="muted">{[longDateTime(a.createdAt), a.staff !== s._id && a.staffName, a.action.startsWith('admin-user-mfa') && a.details].filter(Boolean).join(' · ')}</small>
              </li>
            ))}
            {!s.activity.length && <li className="muted">{tr('ჩანაწერი ჯერ არ არის', 'No records yet')}</li>}
          </ul>}
        </div>
      )}
    </Overlay>
  );
};

/** პანელის თანამშრომლები (staff_users). მაღაზიის კლიენტები — pages/Customers.jsx */
const Users = () => {
  const { can, hasAllPermissions } = useAuth();
  const details = can('staff.details.view');
  const assign = can('staff.role.assign');
  const toast = useToast();
  const [filters, setFilters] = useState({ search: '', role: '', status: '' });
  const [selected, setSelected] = useState(null);
  const [editing, setEditing] = useState(null); // null | {} (ახალი) | თანამშრომელი
  const { data, error, reload } = useRequest((signal) => api.get('/admin-user-list', { signal }).then((r) => r.data), '', { keep: true });
  const active = useRequest((signal) => (assign ? api.get('/role-list', { params: { status: 'active', limit: 100 }, signal }).then((r) => r.data.items) : Promise.resolve(null)), String(assign), { keep: true });
  if (error || active.error) return <LoadError error={error || active.error} reload={error ? reload : active.reload} />;
  const roles = active.data;
  const used = [...new Map((data || []).filter((u) => u.role).map((u) => [u.role._id, u.role])).values()];
  const setFilter = (key) => (e) => setFilters({ ...filters, [key]: e.target.value });
  const q = filters.search.trim().toLowerCase();
  const list = (data || []).filter(
    (u) => (!q || `${u.firstName} ${u.lastName} ${u.email}`.toLowerCase().includes(q)) && (!filters.role || u.role?._id === filters.role) && (!filters.status || u.isActive === (filters.status === 'active'))
  );
  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>{tr('თანამშრომლები', 'Staff')}</h1>
          <p>{tr('ვის აქვს სამართავ პანელზე წვდომა', 'Who has access to the admin panel')}</p>
        </div>
        {hasAllPermissions(['staff.create', 'staff.role.assign']) && (
          <button type="button" className="btn btn-primary" onClick={() => setEditing({})} disabled={!roles}>
            <Icon name="plus" size={18} />{tr(' თანამშრომლის დამატება', ' Add staff member')}
          </button>
        )}
      </div>
      <div className="card filters">
        <div className="filters-grid">
          <Field label={tr('ძიება', 'Search')}><input className="input input-sm" type="search" placeholder={tr('სახელი ან ელ. ფოსტა...', 'Name or email...')} value={filters.search} onChange={setFilter('search')} /></Field>
          <Field label={tr('როლი', 'Role')}>
            <select className="select input-sm" value={filters.role} onChange={setFilter('role')}>
              <option value="">{tr('ყველა', 'All')}</option>
              {used.map((r) => <option key={r._id} value={r._id}>{roleName(r)}</option>)}
            </select>
          </Field>
          <Field label={tr('სტატუსი', 'Status')}>
            <select className="select input-sm" value={filters.status} onChange={setFilter('status')}>
              <option value="">{tr('ყველა', 'All')}</option>
              <option value="active">{tr('აქტიური', 'Active')}</option>
              <option value="inactive">{tr('გამორთული', 'Inactive')}</option>
            </select>
          </Field>
        </div>
      </div>
      {!data ? (
        <Loader />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{tr('თანამშრომელი', 'Staff member')}</th>
                <th>{tr('როლი', 'Role')}</th>
                <th>{tr('სტატუსი', 'Status')}</th>
                <th>2FA</th>
                <th>{tr('ბოლო შესვლა', 'Last sign-in')}</th>
                <th>{tr('დაამატა', 'Added by')}</th>
              </tr>
            </thead>
            <tbody>
              {list.map((u) => (
                <tr key={u._id} className={details ? 'clickable' : ''} onClick={(e) => details && !e.target.closest('button') && setSelected(u._id)}>
                  <td>
                    <div className="person">
                      <span className="avatar">{getInitials(u)}</span>
                      <div>
                        {details ? <button type="button" className="row-link" onClick={() => setSelected(u._id)} aria-haspopup="dialog">{u.firstName} {u.lastName}</button> : <strong>{u.firstName} {u.lastName}</strong>}
                        <span className="sub">{u.email}</span>
                      </div>
                    </div>
                  </td>
                  <td><RolePill role={u.role} /></td>
                  <td><span className={`pill ${u.isActive ? 'pill-success' : 'pill-danger'}`}>{u.isActive ? tr('აქტიური', 'Active') : tr('გამორთული', 'Inactive')}</span></td>
                  <td><span className={`pill ${u.mfaEnabled ? 'pill-success' : 'pill-warning'}`}>{u.mfaEnabled ? tr('ჩართული', 'On') : tr('არ არის', 'Off')}</span></td>
                  <td className="nowrap muted">{u.lastLoginAt ? longDateTime(u.lastLoginAt) : '-'}</td>
                  <td className="muted">{u.createdBy ? `${u.createdBy.firstName} ${u.createdBy.lastName}` : '-'}</td>
                </tr>
              ))}
              {!list.length && (
                <tr>
                  <td colSpan="6" className="empty">{tr('თანამშრომლები ვერ მოიძებნა', 'No staff found')}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {selected && !editing && <StaffModal id={selected} roles={roles} onClose={() => setSelected(null)} onChanged={reload} onEdit={setEditing} />}
      {editing && (
        <StaffForm
          staff={editing._id ? editing : null}
          roles={roles || []}
          onClose={() => setEditing(null)}
          onSaved={(title, description) => {
            setEditing(null);
            toast({ title, description });
            reload();
          }}
        />
      )}
    </div>
  );
};
export default Users;
