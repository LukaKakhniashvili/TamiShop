import { useEffect, useRef, useState } from 'react';
import { useSubmit } from '../hooks/useSubmit';
import { textFor } from '../utils/i18n';
import Icon from './Icon';
import { useModal } from './Overlay';
import { Alert, Field, IconInput, PasswordInput, Submit } from './ui';

/*
 * დადასტურების დონეები. რომელი სჭირდება მოქმედებას, სერვერი წყვეტს (backend/services/confirmation.js); პანელი მხოლოდ
 * შესაბამის ფანჯარას ხსნის და, თუ სერვერი უფრო ძლიერს ითხოვს, იმავე ფანჯარაში ზრდის. შემცირება შეუძლებელია.
 */
const LEVELS = ['none', 'confirmation', 'password', 'password_mfa'];
const EMPTY = { password: '', code: '' };
export const strongest = (...levels) => LEVELS[Math.max(0, ...levels.map((l) => LEVELS.indexOf(l)))];
/** სერვერის მოთხოვნილი დონე ან undefined */
export const requestedLevel = (err) => (err.response?.data?.code === 'STEP_UP_REQUIRED' ? err.response.data.level || 'password_mfa' : undefined);

const needsPassword = (level) => level === 'password' || level === 'password_mfa';
const isComplete = (level, form) => !needsPassword(level) || Boolean(form.password && (level !== 'password_mfa' || form.code.trim()));
const credentialsOf = (level, { password, code }) => (level === 'password_mfa' ? { password, code } : needsPassword(level) ? { password } : undefined);
/** შეცდომის შემდეგ ველები სუფთავდება; პაროლი რჩება მხოლოდ მაშინ, როცა არასწორი კოდი იყო */
const cleared = (err) => (form) => ({ password: err.response?.data?.code === 'MFA_CODE_INVALID' ? form.password : '', code: '' });

/** გაგზავნისას გათიშული ველი ფოკუსს კარგავს — ვაბრუნებთ პირველ ცარიელ ველზე, რომ Escape და Tab კვლავ მუშაობდეს */
const useFocusBack = (ref, busy) =>
  useEffect(() => {
    if (busy || document.activeElement !== document.body) return;
    const empty = [...ref.current.querySelectorAll('input')].find((i) => !i.value);
    (empty || ref.current).focus();
  }, [ref, busy]);

const Credentials = ({ level, form, setForm, busy, t, allowRecovery = false, autoFocus = false }) => {
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  return (
    <>
      <Field label={t.currentPassword}><PasswordInput value={form.password} onChange={set('password')} autoComplete="current-password" autoFocus={autoFocus} disabled={busy} /></Field>
      {level === 'password_mfa' && (
        <Field label={allowRecovery ? t.codeOrRecovery : t.code} hint={t.codeHint}>
          <IconInput icon="shield" value={form.code} onChange={set('code')} inputMode={allowRecovery ? undefined : 'numeric'} autoComplete="one-time-code" maxLength={allowRecovery ? 20 : 6} disabled={busy} />
        </Field>
      )}
    </>
  );
};

/** პაროლი და Authenticator ფორმაში, რომელსაც საკუთარი ველებიც აქვს (children): 2FA-ს განულება, შეცვლა, აღდგენის კოდები */
export const MfaConfirmation = ({ onConfirm, onCancel, submitText, allowRecovery, children }) => {
  const t = textFor('ka');
  const [form, setForm] = useState(EMPTY);
  const { error, busy, submit } = useSubmit(
    () => onConfirm(form),
    (err) => {
      setForm(cleared(err));
      return false;
    }
  );
  const ref = useRef(null);
  useFocusBack(ref, busy);
  return (
    <form className="form-stack" onSubmit={submit} noValidate tabIndex={-1} ref={ref}>
      {children}
      <Alert>{error}</Alert>
      <Credentials level="password_mfa" form={form} setForm={setForm} busy={busy} t={t} allowRecovery={allowRecovery} />
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onCancel} disabled={busy}>{t.cancel}</button>
        <Submit loading={busy} className="btn-primary" disabled={busy || !isComplete('password_mfa', form)}>{submitText || t.confirm}</Submit>
      </div>
    </form>
  );
};

/**
 * ერთი ფანჯარა სამივე დონისთვის. options: { title, message, confirmText, cancelText, danger, lang, level, request, choice }.
 * choice — არასავალდებულო მოსანიშნი: ტექსტი; პასუხი request-ს მეორე არგუმენტად გადაეცემა.
 * request(credentials)-ის დროს ფანჯარა ღიაა: შეცდომა აქვე ჩანს, წარმატებისას იხურება მისი შედეგით. request-ის გარეშე — true/false.
 */
export const ConfirmDialog = ({ options, onResult }) => {
  const t = textFor(options.lang);
  const ref = useRef(null);
  const [level, setLevel] = useState(options.level || 'confirmation');
  const [form, setForm] = useState(EMPTY);
  const [chosen, setChosen] = useState(false);
  const { error, busy, submit } = useSubmit(
    async () => onResult(options.request ? await options.request(credentialsOf(level, form), chosen) : true),
    (err) => {
      setForm(cleared(err));
      const wanted = requestedLevel(err);
      if (!wanted || strongest(level, wanted) === level) return false;
      setLevel(wanted);
      return true;
    }
  );
  const close = () => !busy && onResult(null);
  useModal(ref, close);
  useFocusBack(ref, busy);
  const secure = needsPassword(level);
  const danger = options.danger !== false;

  return (
    <div className="dialog-backdrop" onMouseDown={close}>
      <form className="dialog" role="alertdialog" aria-modal="true" aria-label={options.title} tabIndex={-1} ref={ref} onMouseDown={(e) => e.stopPropagation()} onSubmit={submit} noValidate>
        <div className="dialog-icon">
          <Icon name={secure ? 'lock' : danger ? 'alert' : 'info'} size={22} />
        </div>
        {secure && <small className="muted">{t.securityConfirmation}</small>}
        <h3>{options.title || t.confirmTitle}</h3>
        <p>{options.message || t.confirmText}</p>
        {options.choice && (
          <label className="check dialog-fields">
            <input type="checkbox" checked={chosen} onChange={(e) => setChosen(e.target.checked)} disabled={busy} /> {options.choice}
          </label>
        )}
        {secure && (
          <div className="form-stack dialog-fields">
            <p>{level === 'password_mfa' ? t.mfaReason : t.passwordReason}</p>
            <Credentials level={level} form={form} setForm={setForm} busy={busy} t={t} autoFocus />
          </div>
        )}
        {error && <div className="dialog-fields"><Alert>{error}</Alert></div>}
        <div className="dialog-actions">
          {/* დესტრუქციულ დიალოგში ფოკუსი უსაფრთხო ღილაკზეა — Enter-ით შემთხვევით არაფერი წაიშლება */}
          <button type="button" className="btn" onClick={close} disabled={busy} data-autofocus={(danger && !secure) || undefined}>
            {options.cancelText || t.cancel}
          </button>
          <Submit loading={busy} className={danger ? 'btn-danger' : 'btn-primary'} disabled={busy || !isComplete(level, form)} data-autofocus={(!danger && !secure) || undefined}>
            {options.confirmText || t.confirm}
          </Submit>
        </div>
      </form>
    </div>
  );
};
