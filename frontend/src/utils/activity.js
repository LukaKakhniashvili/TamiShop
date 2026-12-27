// ბოლოს ნანახი პროდუქტები: ბრაუზერში, ხოლო ავტორიზებულისთვის — ანგარიშზეც
import api from '../api/axios';
import { readStore, writeStore } from './storage';

const KEY = 'recentlyViewed';
const MAX = 20;

export const getViewedIds = () => readStore(KEY, []);
export const clearViewed = () => writeStore(KEY, null);

export const syncViewed = async () => {
  const { data } = await api.post('/viewed-sync', { ids: getViewedIds() });
  writeStore(KEY, data.ids);
  return data.ids;
};

// უახლესი პირველია (სერვერი ახლახან ნანახს მეტ წონას აძლევს)
export const trackProductView = (productId) => {
  if (!productId) return;
  writeStore(KEY, [productId, ...getViewedIds().filter((id) => id !== productId)].slice(0, MAX));
  if (localStorage.getItem('token')) syncViewed().catch(() => {});
};
