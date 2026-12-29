import axios from 'axios';

export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, '');
export const API_ORIGIN = API_URL.replace(/\/api$/, '');

// პანელის საკუთარი სესია; მაღაზიის ტოკენთან („token") საერთო არაფერი აქვს
export const TOKEN_KEY = 'arigato_admin_token';
/** სერვერმა სესია უარყო (ვადა, გათიშვა, გაუქმება) — AuthContext მომხმარებელს შესვლის გვერდზე აბრუნებს */
export const SESSION_ENDED = 'arigato-admin:session-ended';

const api = axios.create({ baseURL: API_URL });
api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
api.interceptors.response.use(undefined, (err) => {
  if (err.response?.status === 401 && err.config?.headers?.Authorization) window.dispatchEvent(new Event(SESSION_ENDED));
  return Promise.reject(err);
});

/** სერვერის შეცდომის ტექსტი */
export const errorText = (err, fallback = 'დაფიქსირდა შეცდომა. სცადეთ თავიდან.') =>
  err?.response?.data?.message || (err?.response ? fallback : 'კავშირი ვერ დამყარდა. შეამოწმეთ ინტერნეტი და სცადეთ თავიდან.');

export default api;
