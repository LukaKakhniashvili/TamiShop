import { useEffect, useRef, useState } from 'react';
import api, { errorText } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import useCodeTimers, { formatClock } from '../hooks/useCodeTimers';
import { t } from '../i18n';
import { isNewPhoneValid } from '../utils/phone';
import Icon from './Icon';
import { Alert, Field } from './ui';

const CODE_LENGTH = 6;
const cancelRequest = (requestId) => api.post('/phone-verification-cancel', { requestId }).catch(() => {});

/**
 * ტელეფონის ნომრის დამატება ან შეცვლა SMS კოდით — checkout და პროფილი. ნომერს ანგარიშზე სერვერი ინახავს
 * მხოლოდ სწორი კოდის შემდეგ. <form> არ გამოიყენება, რადგან checkout-ში კომპონენტი ფორმის შიგნითაა.
 */
const PhoneVerification = ({ label = t('ტელეფონის ნომერი'), initialPhone = '', onVerified, error: outerError, autoFocus = false }) => {
  const { setUser } = useAuth();
  const [phone, setPhone] = useState(initialPhone);
  const [code, setCode] = useState('');
  const [request, setRequest] = useState(null); // { requestId, phone }
  const [busy, setBusy] = useState(''); // '' | 'send' | 'verify'
  const [error, setError] = useState('');
  const { timers, setTimers, applyTimers, resendIn, expiresIn } = useCodeTimers(Boolean(request));
  const expired = Boolean(request) && expiresIn === 0;

  // ფანჯრის დახურვა ან გვერდიდან გასვლა დაუსრულებელ მოთხოვნას აუქმებს
  const pending = useRef(null);
  pending.current = request?.requestId || null;
  useEffect(() => () => pending.current && cancelRequest(pending.current), []);

  const changePhone = (e) => {
    setPhone(e.target.value);
    setError('');
    if (!request) return;
    cancelRequest(request.requestId); // კოდი სხვა ნომრისთვის იყო
    setRequest(null);
    setCode('');
  };

  const send = async () => {
    if (busy || resendIn > 0) return;
    if (!isNewPhoneValid(phone)) return setError(t('შეიყვანეთ სწორი ტელეფონის ნომერი'));
    setError('');
    setBusy('send');
    try {
      const { data } = await api.post('/phone-verification-send', { phone });
      applyTimers(data);
      setRequest({ requestId: data.requestId, phone: data.phone });
      setCode('');
    } catch (err) {
      const wait = err.response?.data?.resendAvailableInSeconds;
      if (wait) applyTimers({ resendAvailableInSeconds: wait });
      setError(errorText(err));
    } finally {
      setBusy('');
    }
    return undefined;
  };

  const verify = async () => {
    if (busy || expired || code.length !== CODE_LENGTH) return;
    setError('');
    setBusy('verify');
    try {
      const { data } = await api.post('/phone-verification-verify', { requestId: request.requestId, phone: request.phone, code });
      pending.current = null;
      setRequest(null);
      setBusy('');
      setUser((u) => ({ ...u, ...data.user }));
      onVerified?.(data.user);
    } catch (err) {
      const reason = err.response?.data?.code;
      setCode('');
      setBusy('');
      if (['CODE_EXPIRED', 'TOO_MANY_ATTEMPTS', 'CODE_NOT_FOUND'].includes(reason)) setTimers((x) => ({ ...x, expiresAt: 0 }));
      if (reason !== 'CODE_EXPIRED') setError(errorText(err)); // ვადის გასვლას ქვემოთ გაფრთხილება აჩვენებს
    }
  };
  const onEnter = (action) => (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    action();
  };

  return (
    <div className="otp-panel">
      <Field label={label} required error={!request && !error ? outerError : undefined}>
        <div className="input-row">
          <input
            id="f-phone"
            className={`input ${!request && (error || outerError) ? 'is-invalid' : ''}`}
            type="tel"
            autoComplete="tel"
            placeholder="5XX XX XX XX"
            maxLength={24}
            value={phone}
            onChange={changePhone}
            onKeyDown={onEnter(send)}
            disabled={Boolean(busy)}
            autoFocus={autoFocus}
          />
          {!request && (
            <button type="button" className="btn otp-send" onClick={send} disabled={Boolean(busy) || resendIn > 0 || !phone.trim()}>
              {busy === 'send' ? <span className="spinner" /> : resendIn > 0 ? <span className="otp-timer">{formatClock(resendIn)}</span> : t('კოდის გაგზავნა')}
            </button>
          )}
        </div>
      </Field>
      <Alert>{error}</Alert>
      {request && (
        <>
          {expired ? (
            !error && <Alert type="warning">{t('ვერიფიკაციის კოდის ვადა ამოიწურა. გთხოვთ, მოითხოვოთ ახალი კოდი.')}</Alert>
          ) : (
            <Alert type="info">
              {t('6-ნიშნა კოდი გაიგზავნა ნომერზე {phone}', { phone: request.phone })} · {t('დარჩა')} <span className="otp-timer">{formatClock(expiresIn)}</span>
            </Alert>
          )}
          <Field label={t('ვერიფიკაციის კოდი')} required>
            <div className="input-row">
              <input
                className="input otp-input"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="••••••"
                maxLength={CODE_LENGTH}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                onKeyDown={onEnter(verify)}
                disabled={expired || busy === 'verify'}
                autoFocus
              />
              <button type="button" className="btn btn-primary otp-send" onClick={verify} disabled={Boolean(busy) || expired || code.length !== CODE_LENGTH}>
                {busy === 'verify' ? <span className="spinner" /> : t('კოდის დადასტურება')}
              </button>
            </div>
          </Field>
          <div className="otp-resend">
            <span>
              {resendIn > 0 ? (
                <>
                  {t('კოდის ხელახლა მოთხოვნამდე დარჩა')} <span className="otp-timer">{formatClock(resendIn)}</span>
                </>
              ) : (
                t('არ მიგიღიათ კოდი?')
              )}
            </span>
            <button type="button" className="btn btn-sm" onClick={send} disabled={resendIn > 0 || Boolean(busy)}>
              {busy === 'send' ? <span className="spinner" /> : <Icon name="refresh" size={14} />} {t('კოდის ხელახლა მოთხოვნა')}
            </button>
          </div>
        </>
      )}
    </div>
  );
};
export default PhoneVerification;
