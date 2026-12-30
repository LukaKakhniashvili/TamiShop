import { useState } from 'react';
import { errorText } from '../api/axios';
import Logo from '../components/Logo';
import { Alert, Field, PasswordInput, Submit, getInitials } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/UIContext';
import { longDateTime } from '../utils/date';
import { roleName, tr } from '../utils/i18n';
import { passwordHint, isStrongPassword } from '../utils/password';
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
    if (!isStrongPassword(form.newPassword)) return setError(passwordHint());
    if (form.newPassword !== form.repeat) return setError(tr('პაროლები არ ემთხვევა', 'The passwords do not match'));
    setSaving(true);
    setError('');
    try {
      await changePassword({ currentPassword: form.currentPassword, newPassword: form.newPassword });
      toast({ title: tr('პაროლი შეიცვალა', 'Password changed'), description: tr('სხვა სესიები და სანდო მოწყობილობები გაუქმდა', 'Other sessions and trusted devices were cancelled') });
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
      <Field label={tr('მიმდინარე პაროლი', 'Current password')}>{field('currentPassword', 'current-password')}</Field>
      <Field label={tr('ახალი პაროლი', 'New password')} hint={passwordHint()}>{field('newPassword', 'new-password')}</Field>
      <Field label={tr('გაიმეორეთ ახალი პაროლი', 'Repeat the new password')}>{field('repeat', 'new-password')}</Field>
      <Submit loading={saving} className="btn-primary">{tr('პაროლის შეცვლა', 'Change password')}</Submit>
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
          <h1>{tr('შეცვალეთ პაროლი', 'Change your password')}</h1>
          <p className="muted">{tr('გასაგრძელებლად დააყენეთ საკუთარი პაროლი დროებითის ნაცვლად.', 'To continue, set your own password instead of the temporary one.')}</p>
        </div>
        <PasswordForm />
        <button type="button" className="link" onClick={() => logout()}>{tr('გასვლა', 'Sign out')}</button>
      </div>
    </div>
  );
};

const Profile = () => {
  const { staff } = useAuth();
  return (
    <div>
      <div className="admin-head">
        <h1>{tr('პროფილი', 'Profile')}</h1>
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
              <div><dt>{tr('როლი', 'Role')}</dt><dd>{roleName(staff.role)}</dd></div>
              <div><dt>{tr('ბოლო შესვლა', 'Last sign-in')}</dt><dd>{staff.lastLoginAt ? longDateTime(staff.lastLoginAt) : '-'}</dd></div>
              <div><dt>{tr('ანგარიში შექმნილია', 'Account created')}</dt><dd>{longDateTime(staff.createdAt)}</dd></div>
            </dl>
          </section>
          <section className="card card-pad">
            <h2 className="card-title">{tr('პაროლი', 'Password')}</h2>
            <PasswordForm />
          </section>
        </div>
        <Security />
      </div>
    </div>
  );
};
export default Profile;
