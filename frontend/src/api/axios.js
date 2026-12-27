import axios from 'axios';
import { t } from '../i18n';
import { readStore, writeStore } from '../utils/storage';

export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, '');
export const API_ORIGIN = API_URL.replace(/\/api$/, '');

const api = axios.create({ baseURL: API_URL });

// სტუმრის შეკვეთაზე წვდომის ტოკენები: { [orderId]: token }
const TOKENS_KEY = 'orderTokens';
export const saveOrderToken = (orderId, token) => {
  if (!orderId || !token) return;
  const entries = Object.entries({ ...readStore(TOKENS_KEY, {}), [orderId]: token }).slice(-20);
  writeStore(TOKENS_KEY, Object.fromEntries(entries));
};
const ORDER_URL = /^\/(?:order-details|order-cancel|payment-init|payment-status)\/([a-f0-9]{24})/;

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  const orderId = ORDER_URL.exec(config.url || '')?.[1];
  const orderToken = orderId && readStore(TOKENS_KEY, {})[orderId];
  if (orderToken) config.headers['X-Order-Token'] = orderToken;
  return config;
});

/** სერვერის შეცდომის ტექსტი (თარგმანით, თუ არსებობს) */
export const errorText = (err, fallback = 'დაფიქსირდა შეცდომა. სცადეთ თავიდან.') =>
  t(err?.response?.data?.message || (err?.response ? fallback : 'კავშირი ვერ დამყარდა. შეამოწმეთ ინტერნეტი და სცადეთ თავიდან.'));

export default api;
