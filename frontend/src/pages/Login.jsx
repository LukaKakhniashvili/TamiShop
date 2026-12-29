import { GoogleLogin, GoogleOAuthProvider } from '@react-oauth/google';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/UIContext';
import { errorText } from '../api/axios';
import Icon from '../components/Icon';
import useSeo from '../hooks/useSeo';
import { t } from '../i18n';
import { Alert, Field, IconInput, PasswordInput } from '../components/ui';

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;

const Login = () => {
  const { loginWithGoogle, login: authLogin } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  useSeo({ title: t('შესვლა'), noindex: true });

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const redirectTo = location.state?.from || '/';

  const onLoggedIn = (user) => {
    toast({ title: user?.firstName ? t('მოგესალმებით, {name}!', { name: user.firstName }) : t('მოგესალმებით!') });
    navigate(redirectTo, { replace: true });
  };

  const handleGoogleSuccess = async (credentialResponse) => {
    try {
      onLoggedIn(await loginWithGoogle(credentialResponse.credential));
    } catch (err) {
      setError(errorText(err, 'Google ავტორიზაცია ვერ მოხერხდა. სცადეთ თავიდან.'));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      onLoggedIn(await authLogin(email, password));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth">
      <form className="card auth-card" onSubmit={handleSubmit}>
        <div className="auth-head">
          <h1>{t('შესვლა')}</h1>
          <p>{t('შეკვეთები, მისამართები და სურვილები ერთ ადგილას')}</p>
        </div>

        <div className="form-stack">
          {!error && redirectTo.startsWith('/checkout') && <Alert type="info">{t('შეკვეთის გასაფორმებლად შედით ანგარიშზე ან დარეგისტრირდით. კალათა შენახულია.')}</Alert>}
          <Alert>{error}</Alert>

          <Field label={t('ელ. ფოსტა')}>
            <IconInput
              icon="mail"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              disabled={submitting}
              autoComplete="email"
              placeholder="name@example.com"
              autoFocus
            />
          </Field>

          <Field label={t('პაროლი')}>
            <PasswordInput
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              disabled={submitting}
              autoComplete="current-password"
              placeholder="••••••••"
            />
          </Field>

          <Link to="/forgot-password" className="link auth-forgot">
            {t('დაგავიწყდათ პაროლი?')}
          </Link>

          <button className="btn btn-primary btn-lg btn-block" type="submit" disabled={submitting}>
            {submitting ? (
              <>
                <span className="spinner" /> {t('შესვლა...')}
              </>
            ) : (
              <>
                {t('შესვლა')} <Icon name="arrowRight" size={18} />
              </>
            )}
          </button>
        </div>

        {GOOGLE_CLIENT_ID && (
          <>
            <div className="or-divider">{t('ან')}</div>
            <div className="google-wrap">
              <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
                <GoogleLogin onSuccess={handleGoogleSuccess} onError={() => setError(t('Google ავტორიზაცია ვერ მოხერხდა. სცადეთ თავიდან.'))} shape="rectangular" />
              </GoogleOAuthProvider>
            </div>
          </>
        )}

        <p className="auth-foot">
          {t('ჯერ არ გაქვთ ანგარიში?')}{' '}
          <Link to="/register" state={location.state} className="link">
            {t('რეგისტრაცია')}
          </Link>
        </p>
      </form>
    </div>
  );
};

export default Login;
