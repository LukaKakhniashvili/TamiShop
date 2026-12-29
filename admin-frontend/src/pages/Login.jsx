import { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import api from '../api/axios';
import Icon from '../components/Icon';
import Logo from '../components/Logo';
import { EXPIRED_TEXT, Enroll, isExpired, useSubmit } from '../components/mfa';
import OtpInput, { EMPTY_OTP, isFullOtp } from '../components/OtpInput';
import { Alert, Field, IconInput, Loader, PasswordInput, Submit } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/UIContext';

const Password = ({ notice, onMfa }) => {
  const { login } = useAuth();
  const [form, setForm] = useState({ email: '', password: '' });
  const onChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });
  const { error, setError, busy, submit } = useSubmit(async () => {
    const mfa = await login(form.email, form.password);
    if (mfa) onMfa(mfa);
  });
  const check = (e) => {
    if (form.email.trim() && form.password) return submit(e);
    e.preventDefault();
    return setError('შეიყვანეთ ელ. ფოსტა და პაროლი');
  };
  return (
    <form className="form-stack" onSubmit={check} noValidate>
      <div>
        <h1>შესვლა</h1>
        <p className="muted">მხოლოდ Arigato-ს თანამშრომლებისთვის</p>
      </div>
      <Alert>{error || notice}</Alert>
      <Field label="ელ. ფოსტა">
        <IconInput icon="mail" type="email" name="email" value={form.email} onChange={onChange} autoComplete="username" autoFocus disabled={busy} />
      </Field>
      <Field label="პაროლი">
        <PasswordInput name="password" value={form.password} onChange={onChange} autoComplete="current-password" disabled={busy} />
      </Field>
      <Submit loading={busy} className="btn-primary btn-lg btn-block">შესვლა</Submit>
      <p className="field-hint">პაროლი დაგავიწყდათ? მიმართეთ ადმინისტრატორს — ის დროებით პაროლს მოგცემთ.</p>
    </form>
  );
};

/** Authenticator-ის ან აღდგენის კოდი */
const Verify = ({ mfa, onDone, onExpired }) => {
  const [recovery, setRecovery] = useState(false);
  const [code, setCode] = useState(EMPTY_OTP);
  const [recoveryCode, setRecoveryCode] = useState('');
  const [remember, setRemember] = useState(false);
  const { error, setError, busy, submit } = useSubmit(
    async () => {
      const { challenge } = mfa;
      const { data } = await (recovery ? api.post('/admin-auth-mfa-recovery', { challenge, recoveryCode }) : api.post('/admin-auth-mfa-verify', { challenge, code, rememberDevice: remember }));
      onDone(data);
    },
    (err) => {
      setCode(EMPTY_OTP);
      setRecoveryCode('');
      if (isExpired(err)) onExpired();
      return isExpired(err);
    }
  );
  const toggle = () => {
    setRecovery(!recovery);
    setError('');
  };
  return (
    <form className="form-stack" onSubmit={submit} noValidate>
      <div>
        <h1>ორეტაპიანი ავტორიზაცია</h1>
        <p className="muted">{recovery ? 'შეიყვანეთ ერთ-ერთი აღდგენის კოდი. თითოეული ერთხელ მოქმედებს.' : 'შეიყვანეთ Authenticator აპლიკაციაში მოცემული 6-ნიშნა კოდი.'}</p>
      </div>
      <Alert>{error}</Alert>
      {recovery ? (
        <Field label="აღდგენის კოდი">
          <IconInput icon="lock" value={recoveryCode} onChange={(e) => setRecoveryCode(e.target.value)} placeholder="XXXXX-XXXXX" autoComplete="off" maxLength={20} autoFocus disabled={busy} />
        </Field>
      ) : (
        <>
          <OtpInput value={code} onChange={setCode} disabled={busy} invalid={Boolean(error)} />
          <label className="checkbox">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} disabled={busy} />
            <span className="box"><Icon name="check" size={14} strokeWidth={3} /></span>
            დაიმახსოვრე ეს მოწყობილობა {mfa.trustedDeviceDays} დღით
          </label>
        </>
      )}
      <Submit loading={busy} className="btn-primary btn-lg btn-block" disabled={busy || !(recovery ? recoveryCode.trim() : isFullOtp(code))}>დადასტურება</Submit>
      <button type="button" className="link" onClick={toggle} disabled={busy}>{recovery ? 'Authenticator-ის კოდით შესვლა' : 'აღდგენის კოდის გამოყენება'}</button>
      <p className="field-hint">Authenticator-იც და აღდგენის კოდებიც დაკარგეთ? მიმართეთ ადმინისტრატორს.</p>
    </form>
  );
};

const Login = () => {
  const { staff, status, startSession } = useAuth();
  const toast = useToast();
  const location = useLocation();
  // შეზღუდული ტოკენი (challenge) მხოლოდ მეხსიერებაშია: გვერდის განახლება შესვლას თავიდან იწყებს
  const [mfa, setMfa] = useState(null);
  const [notice, setNotice] = useState('');
  const [enabled, setEnabled] = useState(false); // ჩართვის შემდეგ აღდგენის კოდების ეკრანი აღარ იხურება
  const back = (text = '') => {
    setMfa(null);
    setNotice(text);
  };
  useEffect(() => {
    if (!mfa || enabled) return undefined;
    const timer = setTimeout(() => back(EXPIRED_TEXT), mfa.expiresInSeconds * 1000);
    return () => clearTimeout(timer);
  }, [mfa, enabled]);
  if (status === 'loading') return <Loader />;
  if (staff) return <Navigate to={location.state?.from || '/'} replace />;

  const done = async (data) => {
    const remembered = await startSession(data);
    if (!remembered) toast({ type: 'info', title: 'მოწყობილობა ვერ დამახსოვრდა', description: 'ბრაუზერი cookie-ს ბლოკავს — კოდი ყოველ შესვლაზე დაგჭირდებათ', duration: 8000 });
    if (data.recoveryCodesLeft !== undefined) toast({ type: 'info', title: `დარჩა ${data.recoveryCodesLeft} აღდგენის კოდი`, description: 'ახალი კოდები: პროფილი → უსაფრთხოება', duration: 8000 });
  };
  return (
    <div className="login">
      <div className="card login-card">
        <Logo />
        {!mfa && <Password notice={notice} onMfa={(next) => { setNotice(''); setMfa(next); }} />}
        {mfa?.step === 'verify' && <Verify mfa={mfa} onDone={done} onExpired={() => back(EXPIRED_TEXT)} />}
        {mfa?.step === 'enroll' && (
          <>
            <h1>ორეტაპიანი ავტორიზაციის გააქტიურება</h1>
            <Enroll challenge={mfa.challenge} emailAvailable={mfa.emailAvailable} onEnabled={() => setEnabled(true)} onDone={done} onExpired={() => back(EXPIRED_TEXT)} />
          </>
        )}
        {mfa && !enabled && <button type="button" className="link" onClick={() => back()}>უკან</button>}
      </div>
    </div>
  );
};
export default Login;
