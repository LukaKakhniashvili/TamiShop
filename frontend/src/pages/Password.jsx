import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import api, { errorText } from '../api/axios';
import { Alert, Field, IconInput, PasswordInput, Submit } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/UIContext';
import useSeo from '../hooks/useSeo';
import { t } from '../i18n';

export const PASSWORD_RE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;
export const PASSWORD_HINT = t('მინიმუმ 8 სიმბოლო, დიდი და პატარა ლათინური ასო და ციფრი');

const AuthCard = ({ title, text, onSubmit, children }) => (
  <div className="auth">
    <form className="card auth-card" onSubmit={onSubmit}>
      <div className="auth-head">
        <h1>{title}</h1>
        {text && <p>{text}</p>}
      </div>
      <div className="form-stack">{children}</div>
      <p className="auth-foot">
        <Link to="/login" className="link">{t('შესვლის გვერდი')}</Link>
      </p>
    </form>
  </div>
);

export const ForgotPassword = () => {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  useSeo({ title: t('პაროლის აღდგენა'), noindex: true });
  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data } = await api.post('/auth-password-forgot', { email });
      setMessage(t(data.message));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  };
  return (
    <AuthCard title={t('პაროლის აღდგენა')} text={t('მიიღებთ ბმულს ახალი პაროლის დასაყენებლად.')} onSubmit={submit}>
      <Alert>{error}</Alert>
      <Alert type="success">{message}</Alert>
      {!message && (
        <>
          <Field label={t('ელ. ფოსტა')}>
            <IconInput icon="mail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          </Field>
          <Submit loading={loading} className="btn-primary btn-lg btn-block">{t('ბმულის გაგზავნა')}</Submit>
        </>
      )}
    </AuthCard>
  );
};

export const ResetPassword = () => {
  const { resetPassword } = useAuth();
  const [params] = useSearchParams();
  const token = params.get('token');
  const navigate = useNavigate();
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  useSeo({ title: t('ახალი პაროლი'), noindex: true });
  const submit = async (e) => {
    e.preventDefault();
    if (!PASSWORD_RE.test(password)) return setError(PASSWORD_HINT);
    setLoading(true);
    try {
      await resetPassword(token, password);
      toast({ title: t('პაროლი შეიცვალა') });
      navigate('/profile', { replace: true });
    } catch (err) {
      setError(errorText(err));
      setLoading(false);
    }
    return undefined;
  };
  if (!token) {
    return (
      <AuthCard title={t('ბმული არასწორია')} text={t('მოითხოვეთ აღდგენის ახალი ბმული.')}>
        <Link to="/forgot-password" className="btn btn-primary btn-lg btn-block">{t('პაროლის აღდგენა')}</Link>
      </AuthCard>
    );
  }
  return (
    <AuthCard title={t('ახალი პაროლი')} onSubmit={submit}>
      <Alert>{error}</Alert>
      <Field label={t('ახალი პაროლი')} hint={PASSWORD_HINT}>
        <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="new-password" />
      </Field>
      <Submit loading={loading} className="btn-primary btn-lg btn-block">{t('შენახვა')}</Submit>
    </AuthCard>
  );
};
