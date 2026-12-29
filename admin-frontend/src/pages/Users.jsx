import { useState } from 'react';
import api, { errorText } from '../api/axios';
import Icon from '../components/Icon';
import LoadError from '../components/LoadError';
import Overlay from '../components/Overlay';
import { Alert, Field, Loader, PasswordInput, Submit, getInitials } from '../components/ui';
import { roleLabels } from '../constants';
import { useAuth } from '../context/AuthContext';
import { useConfirm, useToast } from '../context/UIContext';
import { useRequest } from '../hooks/useRequest';
import { longDateTime } from '../utils/date';
import { PASSWORD_HINT, generatePassword, isStrongPassword } from '../utils/password';
import { Toggle } from './fields';
import { StepUp } from './Security';

const EMPTY = { firstName: '', lastName: '', email: '', password: '', role: 'manager', isActive: true };
const SUBJECTS = {
  'admin-auth': 'ავტორიზაცია', 'admin-user': 'თანამშრომელი', customer: 'კლიენტი', order: 'შეკვეთა', product: 'პროდუქტი', category: 'კატეგორია', brand: 'ბრენდი', banner: 'ბანერი',
  campaign: 'კამპანია', 'promo-code': 'პრომოკოდი', bundle: 'კომპლექტი', review: 'შეფასება', 'store-settings': 'პარამეტრები', image: 'სურათი',
};
const VERBS = {
  login: 'შესვლა', 'login-failed': 'წარუმატებელი შესვლა', 'password-change': 'პაროლის შეცვლა', create: 'დამატება', update: 'რედაქტირება', delete: 'წაშლა', export: 'ექსპორტი', reorder: 'გადალაგება',
  upload: 'ატვირთვა', moderate: 'მოდერაცია', 'status-update': 'სტატუსის შეცვლა', 'role-update': 'როლის შეცვლა', 'password-reset': 'პაროლის განულება', 'password-expire': 'პაროლის შეცვლის მოთხოვნა', 'sessions-revoke': 'სესიების დასრულება',
  'mfa-enroll-started': '2FA-ს ჩართვა დაიწყო', 'mfa-enable': '2FA ჩაირთო', 'mfa-verify': 'კოდი დადასტურდა', 'mfa-failed': 'არასწორი კოდი', 'mfa-recovery': 'აღდგენის კოდი გამოყენებულია', 'mfa-recovery-codes': 'ახალი აღდგენის კოდები',
  'mfa-reset-requested': '2FA-ს განულების მოთხოვნა', 'mfa-reset': '2FA-ს განულება', 'device-created': 'მოწყობილობა დამახსოვრდა', 'device-used': 'სანდო მოწყობილობა გამოყენებულია', 'device-revoke': 'მოწყობილობა გაუქმდა', 'device-revoke-all': 'ყველა მოწყობილობა გაუქმდა',
};
/** product-update → „პროდუქტი: რედაქტირება" */
const actionLabel = (action) => {
  const subject = Object.keys(SUBJECTS).find((s) => action.startsWith(`${s}-`));
  return subject ? `${SUBJECTS[subject]}: ${VERBS[action.slice(subject.length + 1)] || action}` : action;
};

const StaffForm = ({ staff, onSaved, onClose }) => {
  const [form, setForm] = useState(staff ? { firstName: staff.firstName, lastName: staff.lastName, email: staff.email } : EMPTY);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const input = (name, props) => <input className="input" value={form[name]} onChange={(e) => setForm({ ...form, [name]: e.target.value })} {...props} />;
  const submit = async (e) => {
    e.preventDefault();
    if (!staff && !isStrongPassword(form.password)) return setError(PASSWORD_HINT);
    setSaving(true);
    setError('');
    try {
      await (staff ? api.put(`/admin-user-update/${staff._id}`, form) : api.post('/admin-user-create', form));
      onSaved(staff ? 'თანამშრომელი განახლდა' : 'თანამშრომელი დაემატა', form.email);
    } catch (err) {
      setError(errorText(err));
      setSaving(false);
    }
    return undefined;
  };
  return (
    <Overlay open onClose={onClose} side="center" title={staff ? 'თანამშრომლის რედაქტირება' : 'ახალი თანამშრომელი'}>
      <form className="form-stack" onSubmit={submit}>
        <Alert>{error}</Alert>
        <div className="form-grid">
          <Field label="სახელი" required>{input('firstName', { required: true, maxLength: 100 })}</Field>
          <Field label="გვარი">{input('lastName', { maxLength: 100 })}</Field>
          <Field label="ელ. ფოსტა" required className="span-2">{input('email', { type: 'email', required: true })}</Field>
        </div>
        {!staff && (
          <>
            <Field label="დროებითი პაროლი" required hint={`${PASSWORD_HINT}. პირველი შესვლისას თანამშრომელი შეცვლის.`}>
              <div className="input-row">
                <PasswordInput value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" required />
                <button type="button" className="btn" onClick={() => setForm({ ...form, password: generatePassword() })}>გენერირება</button>
              </div>
            </Field>
            <Field label="როლი" required>
              <select className="select" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                {Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </Field>
            <Toggle checked={form.isActive} onChange={(isActive) => setForm({ ...form, isActive })}>ანგარიში აქტიურია</Toggle>
          </>
        )}
        <Submit loading={saving} className="btn-primary">{staff ? 'შენახვა' : 'დამატება'}</Submit>
      </form>
    </Overlay>
  );
};

const OneTimeSecret = ({ title, hint, value, email, onClose }) => {
  const toast = useToast();
  const copy = () => navigator.clipboard.writeText(value).then(() => toast({ title: 'დაკოპირდა' }), () => toast({ type: 'error', title: 'ვერ დაკოპირდა — მონიშნეთ ხელით' }));
  return (
    <Overlay open onClose={onClose} side="center" title={title}>
      <div className="form-stack">
        <Alert type="warning">{hint}</Alert>
        <p className="muted">{email}</p>
        <div className="input-row">
          <input className="input temporary-password" value={value} readOnly onFocus={(e) => e.target.select()} aria-label={title} />
          <button type="button" className="btn btn-primary" onClick={copy}>კოპირება</button>
        </div>
      </div>
    </Overlay>
  );
};

/** ორეტაპიანი ავტორიზაციის განულება: მიზეზი და ადმინისტრატორის ხელახალი დადასტურება */
const ResetMfa = ({ staff, onReset, onClose }) => {
  const [reason, setReason] = useState('');
  return (
    <Overlay open onClose={onClose} side="center" title="ორეტაპიანი ავტორიზაციის განულება">
      <StepUp submitText="განულება" onConfirm={async (form) => onReset((await api.post(`/admin-user-mfa-reset/${staff._id}`, { ...form, reason })).data.enrollmentCode)}>
        <Alert type="warning">ჯერ დარწმუნდით, რომ მოთხოვნა ნამდვილად {staff.email}-ისგანაა. მისი სესიები, სანდო მოწყობილობები და აღდგენის კოდები გაუქმდება.</Alert>
        <Field label="მიზეზი" required hint="ინახება აუდიტში"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} /></Field>
      </StepUp>
    </Overlay>
  );
};

const StaffModal = ({ id, onClose, onChanged, onEdit }) => {
  const { staff: me, can } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const [secret, setSecret] = useState(null); // { title, hint, value } — ერთხელ ნაჩვენები
  const [resettingMfa, setResettingMfa] = useState(false);
  const { data: s, error, reload } = useRequest((signal) => api.get(`/admin-user-details/${id}`, { signal }).then((r) => r.data), id, { keep: true });
  const own = me._id === id;

  const run = async (request, title, question) => {
    if (question && !(await confirm(question))) return null;
    setBusy(true);
    try {
      const { data } = await request();
      if (title) toast({ title });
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
  const setRole = (role) =>
    run(() => api.put(`/admin-user-role-update/${id}`, { role }), 'როლი შეიცვალა', { title: 'როლის შეცვლა', message: `${s.email}: ${roleLabels[s.role]} → ${roleLabels[role]}`, confirmText: 'შეცვლა', danger: false });
  const setActive = (isActive) =>
    run(() => api.put(`/admin-user-status-update/${id}`, { isActive }), isActive ? 'ანგარიში გააქტიურდა' : 'ანგარიში გაითიშა', !isActive && { title: 'ანგარიშის გათიშვა', message: `${s.email} მაშინვე დაკარგავს წვდომას.`, confirmText: 'გათიშვა' });
  const reset = async () => {
    const data = await run(() => api.post(`/admin-user-password-reset/${id}`), '', { title: 'პაროლის განულება', message: 'მიმდინარე პაროლი, სესიები და სანდო მოწყობილობები გაუქმდება; მიიღებთ დროებით პაროლს.', confirmText: 'განულება' });
    if (data) setSecret({ title: 'დროებითი პაროლი', hint: 'პაროლი მხოლოდ ახლა ჩანს. გადაეცით თანამშრომელს უსაფრთხო გზით — პირველი შესვლისას შეცვლის.', value: data.temporaryPassword });
  };
  const remove = async () => {
    const done = await run(() => api.delete(`/admin-user-delete/${id}`), 'თანამშრომელი წაიშალა', { title: 'თანამშრომლის წაშლა', message: `ნამდვილად გსურთ ${s.email}-ის წაშლა? დროებით შესაზღუდად საკმარისია გათიშვა.` });
    if (done) onClose();
  };
  if (secret) return <OneTimeSecret {...secret} email={s.email} onClose={() => setSecret(null)} />;
  if (resettingMfa) {
    const done = (value) => {
      setResettingMfa(false);
      setSecret({ title: 'ერთჯერადი კოდი', hint: 'კოდი მხოლოდ ახლა ჩანს და 24 საათი მოქმედებს. გადაეცით უსაფრთხო გზით: პაროლის შემდეგ მით ახალ Authenticator-ს ჩართავს.', value });
      reload();
      onChanged();
    };
    return <ResetMfa staff={s} onReset={done} onClose={() => setResettingMfa(false)} />;
  }
  return (
    <Overlay open onClose={onClose} side="center" className="staff-modal" title="თანამშრომელი">
      {error ? (
        <LoadError error={error} reload={reload} />
      ) : !s ? (
        <Loader />
      ) : (
        <div className="form-stack">
          <dl className="summary-details">
            <div><dt>სახელი და გვარი</dt><dd>{s.firstName} {s.lastName}</dd></div>
            <div><dt>ელ. ფოსტა</dt><dd>{s.email}</dd></div>
            <div><dt>ID</dt><dd><code>{s._id}</code></dd></div>
            <div><dt>ბოლო შესვლა</dt><dd>{s.lastLoginAt ? longDateTime(s.lastLoginAt) : 'ჯერ არ შესულა'}</dd></div>
            <div><dt>შექმნილია</dt><dd>{longDateTime(s.createdAt)}</dd></div>
            <div><dt>აქტიური სესიები</dt><dd>{s.sessions.length}</dd></div>
            <div><dt>ორეტაპიანი ავტორიზაცია</dt><dd>{s.mfaEnabled ? `ჩართულია · სანდო მოწყობილობა: ${s.trustedDevices}` : 'ჩაირთვება მომდევნო შესვლისას'}</dd></div>
          </dl>
          {s.mustChangePassword && <Alert type="info">მომდევნო შესვლისას პაროლის შეცვლა მოეთხოვება.</Alert>}
          {own ? (
            <Alert type="info">ეს თქვენი ანგარიშია: როლს, სტატუსს და წაშლას სხვა ადმინისტრატორი მართავს, პაროლს — თქვენი პროფილიდან ცვლით.</Alert>
          ) : (
            <div className="staff-controls">
              <Field label="როლი">
                <select className="select input-sm" value={s.role} onChange={(e) => setRole(e.target.value)} disabled={busy}>
                  {Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </Field>
              <Toggle checked={s.isActive} onChange={setActive}>ანგარიში აქტიურია</Toggle>
            </div>
          )}
          <div className="form-actions">
            <button type="button" className="btn btn-sm" onClick={() => onEdit(s)}><Icon name="edit" size={15} /> რედაქტირება</button>
            {!own && (
              <>
                <button type="button" className="btn btn-sm" onClick={reset} disabled={busy}><Icon name="lock" size={15} /> პაროლის განულება</button>
                {can('staff.mfa-reset') && <button type="button" className="btn btn-sm" onClick={() => setResettingMfa(true)} disabled={busy}><Icon name="shield" size={15} /> 2FA-ს განულება</button>}
                {!s.mustChangePassword && <button type="button" className="btn btn-sm" onClick={() => run(() => api.put(`/admin-user-password-expire/${id}`), 'პაროლის შეცვლა მოეთხოვება')} disabled={busy}>პაროლის შეცვლის მოთხოვნა</button>}
                <button type="button" className="btn btn-sm" onClick={() => run(() => api.post(`/admin-user-sessions-revoke/${id}`), 'სესიები დასრულდა')} disabled={busy || !s.sessions.length}><Icon name="logout" size={15} /> სესიების დასრულება</button>
                <button type="button" className="btn btn-sm btn-danger" onClick={remove} disabled={busy}><Icon name="trash" size={15} /> წაშლა</button>
              </>
            )}
          </div>
          <h3 className="card-title">ბოლო მოქმედებები</h3>
          <ul className="activity">
            {s.activity.map((a) => (
              <li key={a._id}>
                <span>{actionLabel(a.action)}</span>
                <small className="muted">{[longDateTime(a.createdAt), a.staff !== s._id && a.staffName, a.action.startsWith('admin-user-mfa') && a.details].filter(Boolean).join(' · ')}</small>
              </li>
            ))}
            {!s.activity.length && <li className="muted">ჩანაწერი ჯერ არ არის</li>}
          </ul>
        </div>
      )}
    </Overlay>
  );
};

/** პანელის თანამშრომლები (staff_users). მაღაზიის კლიენტები — pages/Customers.jsx */
const Users = () => {
  const toast = useToast();
  const [filters, setFilters] = useState({ search: '', role: '', status: '' });
  const [selected, setSelected] = useState(null);
  const [editing, setEditing] = useState(null); // null | {} (ახალი) | თანამშრომელი
  const { data, error, reload } = useRequest((signal) => api.get('/admin-user-list', { signal }).then((r) => r.data), '', { keep: true });
  if (error) return <LoadError error={error} reload={reload} />;
  const setFilter = (key) => (e) => setFilters({ ...filters, [key]: e.target.value });
  const q = filters.search.trim().toLowerCase();
  const list = (data || []).filter(
    (u) => (!q || `${u.firstName} ${u.lastName} ${u.email}`.toLowerCase().includes(q)) && (!filters.role || u.role === filters.role) && (!filters.status || u.isActive === (filters.status === 'active'))
  );
  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>თანამშრომლები</h1>
          <p>ვის აქვს სამართავ პანელზე წვდომა</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setEditing({})}>
          <Icon name="plus" size={18} /> თანამშრომლის დამატება
        </button>
      </div>
      <div className="card filters">
        <div className="filters-grid">
          <Field label="ძიება"><input className="input input-sm" type="search" placeholder="სახელი ან ელ. ფოსტა..." value={filters.search} onChange={setFilter('search')} /></Field>
          <Field label="როლი">
            <select className="select input-sm" value={filters.role} onChange={setFilter('role')}>
              <option value="">ყველა</option>
              {Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          <Field label="სტატუსი">
            <select className="select input-sm" value={filters.status} onChange={setFilter('status')}>
              <option value="">ყველა</option>
              <option value="active">აქტიური</option>
              <option value="inactive">გამორთული</option>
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
                <th>თანამშრომელი</th>
                <th>როლი</th>
                <th>სტატუსი</th>
                <th>2FA</th>
                <th>ბოლო შესვლა</th>
                <th>დაამატა</th>
              </tr>
            </thead>
            <tbody>
              {list.map((u) => (
                <tr key={u._id} className="clickable" onClick={(e) => !e.target.closest('button') && setSelected(u._id)}>
                  <td>
                    <div className="person">
                      <span className="avatar">{getInitials(u)}</span>
                      <div>
                        <button type="button" className="row-link" onClick={() => setSelected(u._id)} aria-haspopup="dialog">{u.firstName} {u.lastName}</button>
                        <span className="sub">{u.email}</span>
                      </div>
                    </div>
                  </td>
                  <td><span className={`pill no-dot ${u.role === 'admin' ? 'pill-accent' : 'pill-info'}`}>{roleLabels[u.role]}</span></td>
                  <td><span className={`pill ${u.isActive ? 'pill-success' : 'pill-danger'}`}>{u.isActive ? 'აქტიური' : 'გამორთული'}</span></td>
                  <td><span className={`pill ${u.mfaEnabled ? 'pill-success' : 'pill-warning'}`}>{u.mfaEnabled ? 'ჩართული' : 'არ არის'}</span></td>
                  <td className="nowrap muted">{u.lastLoginAt ? longDateTime(u.lastLoginAt) : '—'}</td>
                  <td className="muted">{u.createdBy ? `${u.createdBy.firstName} ${u.createdBy.lastName}` : '—'}</td>
                </tr>
              ))}
              {!list.length && (
                <tr>
                  <td colSpan="6" className="empty">თანამშრომლები ვერ მოიძებნა</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {selected && !editing && <StaffModal id={selected} onClose={() => setSelected(null)} onChanged={reload} onEdit={setEditing} />}
      {editing && (
        <StaffForm
          staff={editing._id ? editing : null}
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
