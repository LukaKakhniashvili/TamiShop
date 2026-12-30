import { useState } from 'react';
import api, { errorText } from '../../api/axios';
import Overlay from '../../components/Overlay';
import { Alert, Field, PasswordInput, Submit } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/UIContext';
import { t } from '../../i18n';

/** ელ. ფოსტა იცვლება მხოლოდ ახალ მისამართზე გაგზავნილი კოდით; მანამდე ძველი მოქმედებს */
const EmailChange = () => {
  const { user, refreshProfile } = useAuth();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ email: '', password: '', code: '' });
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const field = (name) => ({ value: form[name], onChange: (e) => setForm({ ...form, [name]: e.target.value }) });
  const close = () => {
    setOpen(false);
    setSent(false);
    setError('');
    setForm({ email: '', password: '', code: '' });
  };
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (sent) {
        await api.post('/auth-email-change-verify', { code: form.code.trim() });
        await refreshProfile();
        close();
        toast({ title: t('ელ. ფოსტა შეიცვალა') });
      } else {
        await api.post('/auth-email-change-send', { email: form.email, password: form.password || undefined });
        setSent(true);
      }
    } catch (err) {
      setError(errorText(err));
    }
    setBusy(false);
  };
  return (
    <>
      <div className="input-row">
        <input className="input" value={user.email} readOnly disabled aria-label={t('ელ. ფოსტა')} />
        <button type="button" className="btn" onClick={() => setOpen(true)}>{t('შეცვლა')}</button>
      </div>
      <Overlay open={open} onClose={close} side="center" title={t('ელ. ფოსტის შეცვლა')}>
        <form className="form-stack" onSubmit={submit}>
          <Alert>{error}</Alert>
          {sent ? (
            <>
              <p>{t('კოდი გამოგზავნილია მისამართზე {email}. ის 10 წუთს მოქმედებს.', { email: form.email })}</p>
              <Field label={t('6-ნიშნა კოდი')} required>
                <input className="input" {...field('code')} inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus required />
              </Field>
            </>
          ) : (
            <>
              <Field label={t('ახალი ელ. ფოსტა')} required>
                <input className="input" type="email" {...field('email')} autoComplete="email" maxLength={200} required />
              </Field>
              {user.hasPassword !== false && (
                <Field label={t('მიმდინარე პაროლი')} required>
                  <PasswordInput {...field('password')} autoComplete="current-password" required />
                </Field>
              )}
            </>
          )}
          <Submit loading={busy}>{sent ? t('დადასტურება') : t('კოდის გაგზავნა')}</Submit>
          {sent && <button type="button" className="btn btn-ghost" onClick={() => { setSent(false); setError(''); }}>{t('მისამართის შეცვლა')}</button>}
        </form>
      </Overlay>
    </>
  );
};
export default EmailChange;
