import { useEffect, useRef, useState } from 'react';
import api, { errorText } from '../api/axios';
import { useToast } from '../context/UIContext';
import Icon from './Icon';
import OtpInput, { EMPTY_OTP, isFullOtp } from './OtpInput';
import { Alert, Field, IconInput, Submit } from './ui';

export const EXPIRED_TEXT = 'ავტორიზაციის სესიის ვადა ამოიწურა. გთხოვთ, ხელახლა გაიაროთ ავტორიზაცია.';
export const isExpired = (err) => err.response?.data?.code === 'MFA_CHALLENGE_EXPIRED';

/** ფორმის გაგზავნა: ერთდროულად ერთი მოთხოვნა, შეცდომის ტექსტი */
export const useSubmit = (action, onFail) => {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const sending = useRef(false); // state შემდეგ დახატვამდე არ იცვლება — ორმაგ გაგზავნას ref აჩერებს
  const submit = async (e) => {
    e?.preventDefault();
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      if (!onFail?.(err)) setError(errorText(err));
    }
    sending.current = false;
    setBusy(false);
  };
  return { error, setError, busy, submit };
};

export const useCopy = () => {
  const toast = useToast();
  return (text) => navigator.clipboard.writeText(text).then(() => toast({ title: 'დაკოპირდა' }), () => toast({ type: 'error', title: 'ვერ დაკოპირდა — მონიშნეთ ხელით' }));
};

/** ვინაობის დადასტურება: კოდი წერილიდან ან ადმინისტრატორისგან */
const Identity = ({ challenge, emailAvailable, onSetup, onExpired }) => {
  const [code, setCode] = useState('');
  const [resendIn, setResendIn] = useState(0);
  const [sent, setSent] = useState(false);
  useEffect(() => {
    if (!resendIn) return undefined;
    const timer = setTimeout(() => setResendIn(resendIn - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);
  const fail = (err) => {
    if (err.response?.data?.resendAvailableInSeconds) setResendIn(err.response.data.resendAvailableInSeconds);
    if (isExpired(err)) onExpired();
    return isExpired(err);
  };
  const send = useSubmit(async () => {
    const { data } = await api.post('/admin-auth-mfa-identity-send', { challenge });
    setResendIn(data.resendAvailableInSeconds);
    setSent(true);
  }, fail);
  const confirm = useSubmit(async () => {
    try {
      onSetup((await api.post('/admin-auth-mfa-setup', { challenge, identityCode: code })).data);
    } catch (err) {
      setCode('');
      throw err;
    }
  }, fail);
  return (
    <form className="form-stack" onSubmit={confirm.submit} noValidate>
      <p className="muted">
        {emailAvailable ? 'ჯერ დაადასტურეთ ვინაობა: მიიღეთ კოდი თანამშრომლის ელ. ფოსტაზე ან გამოიყენეთ ადმინისტრატორისგან მიღებული ერთჯერადი კოდი.' : 'ჯერ დაადასტურეთ ვინაობა ადმინისტრატორისგან მიღებული ერთჯერადი კოდით.'}
      </p>
      <Alert>{confirm.error || send.error}</Alert>
      {sent && <Alert type="success">კოდი გაიგზავნა თქვენს ელ. ფოსტაზე</Alert>}
      {emailAvailable && (
        <button type="button" className="btn btn-block" onClick={send.submit} disabled={send.busy || resendIn > 0}>
          <Icon name="mail" size={18} /> {resendIn ? `ხელახლა გაგზავნა (${resendIn})` : sent ? 'ხელახლა გაგზავნა' : 'კოდის გაგზავნა ელ. ფოსტაზე'}
        </button>
      )}
      <Field label="დადასტურების კოდი">
        <IconInput icon="shield" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" maxLength={20} disabled={confirm.busy} />
      </Field>
      <Submit loading={confirm.busy} className="btn-primary btn-lg btn-block" disabled={confirm.busy || !code.trim()}>გაგრძელება</Submit>
    </form>
  );
};

const Activate = ({ challenge, setup, onDone, onExpired }) => {
  const copy = useCopy();
  const [code, setCode] = useState(EMPTY_OTP);
  const { error, busy, submit } = useSubmit(
    async () => onDone((await api.post('/admin-auth-mfa-enable', { challenge, code })).data),
    (err) => {
      setCode(EMPTY_OTP);
      if (isExpired(err)) onExpired();
      return isExpired(err);
    }
  );
  return (
    <form className="form-stack" onSubmit={submit} noValidate>
      <p className="muted">დაასკანერეთ QR კოდი Authenticator აპლიკაციით და შეიყვანეთ გენერირებული 6-ნიშნა კოდი.</p>
      <img className="mfa-qr" src={setup.qr} alt="QR კოდი Authenticator აპლიკაციისთვის" width="200" height="200" />
      <details className="mfa-manual">
        <summary>ვერ ასკანერებთ? შეიყვანეთ გასაღები ხელით</summary>
        <div className="input-row">
          <input className="input temporary-password" value={setup.secret} readOnly onFocus={(e) => e.target.select()} aria-label="გასაღები" />
          <button type="button" className="btn" onClick={() => copy(setup.secret.replace(/ /g, ''))}>კოპირება</button>
        </div>
        <p className="field-hint">ანგარიში: {setup.account} · ტიპი: დროზე დაფუძნებული (TOTP)</p>
      </details>
      <Alert>{error}</Alert>
      <OtpInput value={code} onChange={setCode} disabled={busy} invalid={Boolean(error)} />
      <Submit loading={busy} className="btn-primary btn-lg btn-block" disabled={busy || !isFullOtp(code)}>გააქტიურება</Submit>
    </form>
  );
};

/** ერთხელ ნაჩვენები აღდგენის კოდები */
export const RecoveryCodes = ({ codes, onDone, doneText = 'გაგრძელება' }) => {
  const copy = useCopy();
  const [saved, setSaved] = useState(false);
  const download = () => {
    const url = URL.createObjectURL(new Blob([`Arigato Admin — აღდგენის კოდები (თითო ერთხელ მოქმედებს)\n\n${codes.join('\n')}\n`], { type: 'text/plain' }));
    Object.assign(document.createElement('a'), { href: url, download: 'arigato-recovery-codes.txt' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div className="form-stack">
      <Alert type="warning">აღდგენის კოდები მხოლოდ ახლა ჩანს. შეინახეთ უსაფრთხო ადგილას — თითოეული ერთხელ მოქმედებს, თუ Authenticator-ს დაკარგავთ.</Alert>
      <ul className="recovery-codes">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
      <div className="form-actions">
        <button type="button" className="btn btn-sm" onClick={() => copy(codes.join('\n'))}>კოპირება</button>
        <button type="button" className="btn btn-sm" onClick={download}><Icon name="download" size={15} /> ჩამოტვირთვა</button>
      </div>
      <label className="checkbox">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
        <span className="box"><Icon name="check" size={14} strokeWidth={3} /></span>
        კოდები შევინახე
      </label>
      <button type="button" className="btn btn-primary btn-lg btn-block" disabled={!saved} onClick={onDone}>{doneText}</button>
    </div>
  );
};

/** ჩართვა: ვინაობა → QR და პირველი კოდი → აღდგენის კოდები. onEnabled/onDone იღებს ახალ სესიას */
export const Enroll = ({ challenge, emailAvailable, verified = false, onEnabled, onDone, onExpired }) => {
  const [setup, setSetup] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!verified) return undefined;
    let active = true;
    api.post('/admin-auth-mfa-setup', { challenge }).then(
      ({ data }) => active && setSetup(data),
      (err) => active && (isExpired(err) ? onExpired() : setError(errorText(err)))
    );
    return () => {
      active = false;
    };
  }, [challenge, verified]);
  if (result) return <RecoveryCodes codes={result.recoveryCodes} onDone={() => onDone(result)} />;
  if (setup) return <Activate challenge={challenge} setup={setup} onDone={(data) => { onEnabled?.(data); setResult(data); }} onExpired={onExpired} />;
  if (verified) return error ? <Alert>{error}</Alert> : <p className="muted">იტვირთება...</p>;
  return <Identity challenge={challenge} emailAvailable={emailAvailable} onSetup={setSetup} onExpired={onExpired} />;
};
