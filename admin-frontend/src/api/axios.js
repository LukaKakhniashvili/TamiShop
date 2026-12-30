import axios from 'axios';
import { serverText, tr } from '../utils/i18n';

export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, '');
export const API_ORIGIN = API_URL.replace(/\/api$/, '');

// პანელის საკუთარი სესია; მაღაზიის ტოკენთან („token") საერთო არაფერი აქვს
export const TOKEN_KEY = 'arigato_admin_token';
/** სერვერმა სესია უარყო (ვადა, გათიშვა, გაუქმება) — AuthContext მომხმარებელს შესვლის გვერდზე აბრუნებს */
export const SESSION_ENDED = 'arigato-admin:session-ended';

/** უფლება აღარ არის (როლი შეიცვალა) — AuthContext უფლებებს ხელახლა კითხულობს */
export const FORBIDDEN = 'arigato-admin:forbidden';

/** წვდომის კოდი საჭიროა ან მისი შემოწმება მიუწვდომელია — ეკრანს AccessGate აჩვენებს */
export const GATE_CLOSED = 'arigato:gate-closed';
const GATE_CODES = ['ACCESS_GATE_REQUIRED', 'ACCESS_GATE_UNAVAILABLE'];
export const isGateError = (err) => GATE_CODES.includes(err?.response?.data?.code);
// მხოლოდ ბრაუზერისთვის, რომელმაც სესიის cookie არ მიიღო
const GATE_KEY = 'accessGate';
let gateToken = '';
try {
  gateToken = sessionStorage.getItem(GATE_KEY) || '';
} catch {
  /* sessionStorage მიუწვდომელია */
}
export const saveGateToken = (token) => {
  gateToken = token;
  try {
    sessionStorage.setItem(GATE_KEY, token);
  } catch {
    /* ტოკენი მხოლოდ გვერდის განახლებამდე დარჩება */
  }
};

// cookie: წვდომის კოდის სესია და სანდო მოწყობილობა
const api = axios.create({ baseURL: API_URL, withCredentials: true });
api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  if (gateToken) config.headers['X-Access-Gate'] = gateToken;
  return config;
});
api.interceptors.response.use(undefined, (err) => {
  if (err.response?.status === 401 && err.config?.headers?.Authorization) window.dispatchEvent(new Event(SESSION_ENDED));
  if (err.response?.status === 403 && (err.response.data?.code === 'FORBIDDEN' || err.response.data instanceof Blob)) window.dispatchEvent(new Event(FORBIDDEN));
  if (isGateError(err)) window.dispatchEvent(new CustomEvent(GATE_CLOSED, { detail: err.response.data.code }));
  return Promise.reject(err);
});

/** სერვერის შეცდომის ტექსტი */
export const errorText = (err, fallback = tr('დაფიქსირდა შეცდომა. სცადეთ თავიდან.', 'Something went wrong. Please try again.')) =>
  serverText(err?.response?.data?.message) || (err?.response ? fallback : tr('კავშირი ვერ დამყარდა. შეამოწმეთ ინტერნეტი და სცადეთ თავიდან.', 'Could not connect. Check your internet connection and try again.'));

export default api;
