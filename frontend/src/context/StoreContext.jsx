import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import api from '../api/axios';

const StoreContext = createContext(null);
const EMPTY_SETTINGS = { contact: {}, social: {}, topBarText: '', deliveryMethods: [], availablePages: [], hasFaq: false };

/** მაღაზიის საერთო მონაცემები (კატეგორიების ხე, კონტაქტი, მიწოდება) — ერთხელ იტვირთება მთელი საიტისთვის */
export const StoreProvider = ({ children }) => {
  const [categories, setCategories] = useState(null);
  const [settings, setSettings] = useState(EMPTY_SETTINGS);

  const reload = useCallback(() => {
    api.get('/category-list', { params: { withStats: true } }).then(({ data }) => setCategories(data), () => setCategories((c) => c || []));
    api.get('/store-settings').then(({ data }) => setSettings({ ...EMPTY_SETTINGS, ...data }), () => {});
  }, []);
  useEffect(reload, [reload]);

  const value = useMemo(() => {
    const all = categories || [];
    const byId = new Map(all.map((c) => [c._id, c]));
    const childrenOf = (id) => all.filter((c) => (c.parentId && byId.has(c.parentId) ? c.parentId : null) === (id || null));
    const rootOf = (id) => {
      let c = byId.get(id);
      for (let i = 0; c && byId.has(c.parentId) && i < 10; i++) c = byId.get(c.parentId);
      return c || null;
    };
    return {
      loading: !categories,
      categories: all,
      // მენიუ: ყველა აქტიური კატეგორია ადმინის თანმიმდევრობით (გამორთულებს სერვერი არ აბრუნებს)
      menuRoots: childrenOf(null),
      menuChildrenOf: childrenOf,
      // მთავარი გვერდის ფილები და გვერდების ბმულები — მხოლოდ კატეგორიები პროდუქტებით
      roots: childrenOf(null).filter((c) => c.productCount > 0),
      childrenOf: (id) => childrenOf(id).filter((c) => c.productCount > 0),
      rootOf,
      settings,
      reload,
    };
  }, [categories, settings, reload]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
};

export const useStore = () => useContext(StoreContext);
