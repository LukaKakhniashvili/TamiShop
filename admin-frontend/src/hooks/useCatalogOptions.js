import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useRequest } from './useRequest';

/*
 * კატეგორიები და ბრენდები ფილტრებისთვის. უფლების გარეშე ან შეცდომისას null: ფილტრი უბრალოდ არ ჩანს, გვერდი კი მუშაობს.
 * მხოლოდ პანელის endpoint-ები (*-admin-list): მაღაზიის მისამართს (მაგ. /brand-list) მაღაზიის წვდომის კოდი სჭირდება და პანელს უარს ეუბნება.
 */
const useOptions = (permissions, key, load) => useRequest((signal) => load(signal).catch(() => null), useAuth().can(permissions) ? key : null).data;

export const useCategoryOptions = () => useOptions(['categories.view', 'products.view'], 'categories', (signal) => api.get('/category-admin-list', { signal }).then((r) => r.data));
export const useBrandOptions = () => useOptions(['brands.view', 'products.view'], 'brands', (signal) => api.get('/brand-admin-list', { params: { limit: 200 }, signal }).then((r) => r.data.items));
