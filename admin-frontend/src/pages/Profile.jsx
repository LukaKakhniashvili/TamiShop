import { useState } from 'react';
import { errorText } from '../api/axios';
import Logo from '../components/Logo';
import { Alert, Field, PasswordInput, Submit, getInitials } from '../components/ui';
import { roleLabels } from '../constants';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/UIContext';
import { longDateTime } from '../utils/date';
import { PASSWORD_HINT, isStrongPassword } from '../utils/password';
import Security from './Security';

const EMPTY = { currentPassword: '', newPassword: '', repeat: '' };

const PasswordForm = () => {
  const { changePassword } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const field = (name, autoComplete) => <PasswordInput value={form[name]} onChange={(e) => setForm({ ...form, [name]: e.target.value })} autoComplete={autoComplete} required />;
  const submit = async (e) => {
    e.preventDefault();
    if (!isStrongPassword(form.newPassword)) return setError(PASSWORD_HINT);
    if (form.newPassword !== form.repeat) return setError('პაროლები არ ემთხვევა');
    setSaving(true);
    setError('');
    try {
      await changePassword({ currentPassword: form.currentPassword, newPassword: form.newPassword });
      toast({ title: 'პაროლი შეიცვალა', description: 'სხვა სესიები და სანდო მოწყობილობები გაუქმდა' });
      setForm(EMPTY);
    } catch (err) {
      setError(errorText(err));
    }
    setSaving(false);
    return undefined;
  };
  return (
    <form className="form-stack" onSubmit={submit}>
      <Alert>{error}</Alert>
      <Field label="მიმდინარე პაროლი">{field('currentPassword', 'current-password')}</Field>
      <Field label="ახალი პაროლი" hint={PASSWORD_HINT}>{field('newPassword', 'new-password')}</Field>
      <Field label="გაიმეორეთ ახალი პაროლი">{field('repeat', 'new-password')}</Field>
      <Submit loading={saving} className="btn-primary">პაროლის შეცვლა</Submit>
    </form>
  );
};

/** დროებითი პაროლით შესვლის შემდეგ — სანამ არ შეიცვლება, პანელი არ იხსნება */
export const ForcedPasswordChange = () => {
  const { logout } = useAuth();
  return (
    <div className="login">
      <div className="card login-card">
        <Logo />
        <div>
          <h1>შეცვალეთ პაროლი</h1>
          <p className="muted">გასაგრძელებლად დააყენეთ საკუთარი პაროლი დროებითის ნაცვლად.</p>
        </div>
        <PasswordForm />
        <button type="button" className="link" onClick={() => logout()}>გასვლა</button>
      </div>
    </div>
  );
};

const Profile = () => {
  const { staff } = useAuth();
  return (
    <div>
      <div className="admin-head">
        <h1>პროფილი</h1>
      </div>
      <div className="profile-grid">
        <div className="profile-side">
          <section className="card card-pad">
            <div className="profile-id">
              <span className="avatar avatar-lg">{getInitials(staff)}</span>
              <div>
                <h2>{staff.firstName} {staff.lastName}</h2>
                <p className="muted">{staff.email}</p>
              </div>
            </div>
            <dl className="summary-details">
              <div><dt>როლი</dt><dd>{roleLabels[staff.role]}</dd></div>
              <div><dt>ბოლო შესვლა</dt><dd>{staff.lastLoginAt ? longDateTime(staff.lastLoginAt) : '—'}</dd></div>
              <div><dt>ანგარიში შექმნილია</dt><dd>{longDateTime(staff.createdAt)}</dd></div>
            </dl>
          </section>
          <section className="card card-pad">
            <h2 className="card-title">პაროლი</h2>
            <PasswordForm />
          </section>
        </div>
        <Security />
      </div>
    </div>
  );
};
export default Profile;
