import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import api, { GATE_CLOSED, errorText, saveGateToken } from '../api/axios';
import '../styles/accessGate.css';
import Icon from './Icon';
import { LogoMark } from './Logo';
import { Alert, Loader, PasswordInput, Submit } from './ui';
import { tr } from '../utils/i18n';

const APP = 'admin';
// აპლიკაციის კოდი (გვერდები, პროფილი, მონაცემები) მხოლოდ წვდომის დადასტურების შემდეგ იტვირთება
const App = lazy(() => import('../App'));
const MAX_TIMEOUT = 2 ** 31 - 1;

const fetchStatus = () => api.get('/access-gate-status', { params: { app: APP } }).then((r) => r.data);

const Screen = ({ icon, title, text, children }) => (
  <main className="gate">
    <div className="gate-card">
      <div className="gate-logo">
        <LogoMark size={44} />
        <strong>Arigato Admin</strong>
      </div>
      <span className="gate-icon"><Icon name={icon} size={26} /></span>
      <h1>{title}</h1>
      <p>{text}</p>
      {children}
    </div>
    <p className="gate-foot">{tr('შეზღუდული წვდომა სატესტო გარემოზე', 'Restricted access to the test environment')}</p>
  </main>
);

const CodeForm = ({ onOpen }) => {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const form = useRef(null);
  const sending = useRef(false); // state შემდეგ დახატვამდე არ იცვლება — ორმაგ გაგზავნას ref აჩერებს
  useEffect(() => {
    if (!busy) form.current?.querySelector('input').focus();
  }, [busy]);

  const submit = async (e) => {
    e.preventDefault();
    if (sending.current || !code) return;
    sending.current = true;
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post('/access-gate-verify', { app: APP, code });
      // სესია HttpOnly cookie-შია. თუ ბრაუზერმა ის არ მიიღო, მხოლოდ ამ ჩანართში ინახება სესიის ტოკენი (არა კოდი)
      const status = data.enabled ? await fetchStatus() : data;
      if (!status.granted) saveGateToken(data.token);
      onOpen(status.granted ? status : data);
    } catch (err) {
      setCode('');
      setError(errorText(err));
      setBusy(false);
      sending.current = false;
    }
  };
  return (
    <form className="gate-form" onSubmit={submit} ref={form} noValidate>
      <Alert>{error}</Alert>
      <PasswordInput value={code} onChange={(e) => setCode(e.target.value)} placeholder={tr('წვდომის კოდი', 'Access code')} aria-label={tr('წვდომის კოდი', 'Access code')} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={72} disabled={busy} />
      <Submit loading={busy} className="btn-primary btn-lg btn-block">{tr('შესვლა', 'Sign in')}</Submit>
    </form>
  );
};

/**
 * სატესტო გარემოს წვდომის კოდი — აპლიკაციის ფესვი. აქ მხოლოდ ეკრანი იმართება; API-ს სერვერი თავად იცავს.
 * მისამართი არ იცვლება, ამიტომ კოდის შემდეგ მოთხოვნილი გვერდი იხსნება.
 */
const AccessGate = () => {
  const [gate, setGate] = useState({ status: 'loading' }); // loading | locked | open | error
  const open = useCallback(({ expiresAt }) => setGate({ status: 'open', expiresAt }), []);
  const checking = useRef(false); // რამდენიმე ერთდროული უარი ერთხელ მოწმდება
  const check = useCallback(() => {
    if (checking.current) return;
    checking.current = true;
    fetchStatus()
      .then((data) => (data.granted ? open(data) : setGate({ status: 'locked' })), () => setGate({ status: 'error' }))
      .finally(() => {
        checking.current = false;
      });
  }, [open]);
  useEffect(() => {
    check();
    // ერთი მოთხოვნის უარი საკმარისი არ არის: კოდს მხოლოდ მაშინ ვითხოვთ, თუ სერვერი ადასტურებს, რომ პანელის წვდომა აღარ მოქმედებს
    const onClosed = () => check();
    const onShow = (e) => e.persisted && check(); // „უკან" ღილაკით აღდგენილი გვერდი
    window.addEventListener(GATE_CLOSED, onClosed);
    window.addEventListener('pageshow', onShow);
    return () => {
      window.removeEventListener(GATE_CLOSED, onClosed);
      window.removeEventListener('pageshow', onShow);
    };
  }, [check]);
  useEffect(() => {
    if (!gate.expiresAt) return undefined;
    const timer = setTimeout(check, Math.min(Math.max(new Date(gate.expiresAt) - Date.now(), 0) + 1000, MAX_TIMEOUT));
    return () => clearTimeout(timer);
  }, [gate, check]);

  if (gate.status === 'open') {
    return (
      <Suspense fallback={<Loader />}>
        <App />
      </Suspense>
    );
  }
  if (gate.status === 'loading') return <Loader />;
  if (gate.status === 'error') {
    const retry = () => {
      setGate({ status: 'loading' });
      check();
    };
    return (
      <Screen icon="alert" title={tr('წვდომა ვერ შემოწმდა', 'Access could not be checked')} text={tr('სერვერთან კავშირი ვერ დამყარდა ან წვდომის შემოწმება მიუწვდომელია.', 'The server could not be reached or the access check is unavailable.')}>
        <button type="button" className="btn btn-primary btn-lg btn-block" onClick={retry}><Icon name="refresh" size={18} />{tr(' თავიდან ცდა', ' Try again')}</button>
      </Screen>
    );
  }
  return (
    <Screen icon="shield" title={tr('სატესტო გარემო', 'Test environment')} text={tr('ეს არის სატესტო გარემო. გასაგრძელებლად შეიყვანეთ წვდომის კოდი.', 'This is a test environment. Enter the access code to continue.')}>
      <CodeForm onOpen={open} />
    </Screen>
  );
};
export default AccessGate;
