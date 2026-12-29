import { useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { errorText } from '../api/axios';
import Logo from '../components/Logo';
import { Alert, Field, IconInput, Loader, PasswordInput, Submit } from '../components/ui';
import { useAuth } from '../context/AuthContext';

const Login = () => {
  const { staff, status, login } = useAuth();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  if (status === 'loading') return <Loader />;
  if (staff) return <Navigate to={location.state?.from || '/'} replace />;

  const onChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    if (!form.email.trim() || !form.password) return setError('შეიყვანეთ ელ. ფოსტა და პაროლი');
    setSaving(true);
    setError('');
    try {
      await login(form.email, form.password);
    } catch (err) {
      setError(errorText(err));
      setSaving(false);
    }
    return undefined;
  };
  return (
    <div className="login">
      <form className="card login-card" onSubmit={submit} noValidate>
        <Logo />
        <div>
          <h1>შესვლა</h1>
          <p className="muted">მხოლოდ Arigato-ს თანამშრომლებისთვის</p>
        </div>
        <Alert>{error}</Alert>
        <Field label="ელ. ფოსტა">
          <IconInput icon="mail" type="email" name="email" value={form.email} onChange={onChange} autoComplete="username" autoFocus disabled={saving} />
        </Field>
        <Field label="პაროლი">
          <PasswordInput name="password" value={form.password} onChange={onChange} autoComplete="current-password" disabled={saving} />
        </Field>
        <Submit loading={saving} className="btn-primary btn-lg btn-block">შესვლა</Submit>
        <p className="field-hint">პაროლი დაგავიწყდათ? მიმართეთ ადმინისტრატორს — ის დროებით პაროლს მოგცემთ.</p>
      </form>
    </div>
  );
};
export default Login;
