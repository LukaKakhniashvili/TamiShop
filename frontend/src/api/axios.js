import axios from 'axios';
import { t } from '../i18n';
import { localize } from '../i18n/localize';
import { readStore, writeStore } from '../utils/storage';

export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, '');
export const API_ORIGIN = API_URL.replace(/\/api$/, '');

/** წვდომის კოდი საჭიროა ან მისი შემოწმება მიუწვდომელია — ეკრანს AccessGate აჩვენებს */
export const GATE_CLOSED = 'arigato:gate-closed';
/** ტექნიკური რეჟიმი ჩაირთო, სანამ გვერდი ღია იყო */
export const MAINTENANCE = 'arigato:maintenance';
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

// cookie: წვდომის კოდის სესია
const api = axios.create({ baseURL: API_URL, withCredentials: true });

// სტუმრის შეკვეთაზე წვდომის ტოკენები: { [orderId]: token }
const TOKENS_KEY = 'orderTokens';
export const saveOrderToken = (orderId, token) => {
  if (!orderId || !token) return;
  const entries = Object.entries({ ...readStore(TOKENS_KEY, {}), [orderId]: token }).slice(-20);
  writeStore(TOKENS_KEY, Object.fromEntries(entries));
};
const ORDER_URL = /^\/(?:order-details|order-cancel|order-document|payment-init|payment-status)\/([a-f0-9]{24})/;

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  if (gateToken) config.headers['X-Access-Gate'] = gateToken;
  const orderId = ORDER_URL.exec(config.url || '')?.[1];
  const orderToken = orderId && readStore(TOKENS_KEY, {})[orderId];
  if (orderToken) config.headers['X-Order-Token'] = orderToken;
  return config;
});

api.interceptors.response.use((res) => Object.assign(res, { data: localize(res.data) }), (err) => {
  localize(err?.response?.data); // მაგ. გადათვლილი კალათა 409 პასუხში
  if (isGateError(err)) window.dispatchEvent(new CustomEvent(GATE_CLOSED, { detail: err.response.data.code }));
  if (err?.response?.data?.code === 'MAINTENANCE') window.dispatchEvent(new Event(MAINTENANCE));
  return Promise.reject(err);
});

/** სერვერის შეცდომის ტექსტი (თარგმანით, თუ არსებობს) */
export const errorText = (err, fallback = 'დაფიქსირდა შეცდომა. სცადეთ თავიდან.') =>
  t(err?.response?.data?.message || (err?.response ? fallback : 'კავშირი ვერ დამყარდა. შეამოწმეთ ინტერნეტი და სცადეთ თავიდან.'));

export default api;
