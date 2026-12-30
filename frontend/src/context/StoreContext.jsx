import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import api from '../api/axios';

const StoreContext = createContext(null);
const EMPTY_SETTINGS = { contact: {}, social: {}, topBarText: '', deliveryMethods: [], availablePages: [], hasFaq: false };

const STALE_MS = 60 * 1000;
const homePosition = (c) => c.homeOrder ?? Infinity;

/** მაღაზიის საერთო მონაცემები (კატეგორიების ხე, კონტაქტი, მიწოდება) — ერთხელ იტვირთება მთელი საიტისთვის */
export const StoreProvider = ({ children }) => {
  const [categories, setCategories] = useState(null);
  const [settings, setSettings] = useState(EMPTY_SETTINGS);

  const loadedAt = useRef(0);

  const reload = useCallback(() => {
    loadedAt.current = Date.now();
    api.get('/category-list', { params: { withStats: true } }).then(({ data }) => setCategories(data), () => setCategories((c) => c || []));
    api.get('/store-settings').then(({ data }) => setSettings({ ...EMPTY_SETTINGS, ...data }), () => {});
  }, []);
  useEffect(reload, [reload]);
  // პანელში შეცვლილი მენიუ ღია ჩანართში დაბრუნებისას ახლდება
  useEffect(() => {
    const onVisible = () => document.visibilityState === 'visible' && Date.now() - loadedAt.current > STALE_MS && reload();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [reload]);

  const value = useMemo(() => {
    const all = categories || [];
    const byId = new Map(all.map((c) => [c._id, c]));
    const children = new Map();
    all.forEach((c) => {
      const parent = byId.has(c.parentId) ? c.parentId : null;
      children.set(parent, [...(children.get(parent) || []), c]);
    });
    const childrenOf = (id) => children.get(id || null) || [];
    // inCatalog სერვერი ითვლის მშობლების გათვალისწინებით; პროდუქტების გარეშე კატეგორიაც ჩანს
    const catalogChildrenOf = (id) => childrenOf(id).filter((c) => c.inCatalog !== false);
    const rootOf = (id) => {
      let c = byId.get(id);
      for (let i = 0; c && byId.has(c.parentId) && i < 10; i++) c = byId.get(c.parentId);
      return c || null;
    };
    return {
      loading: !categories,
      categories: all,
      // „კატალოგის" მენიუ პანელის თანმიმდევრობით
      catalogRoots: catalogChildrenOf(null),
      catalogChildrenOf,
      // „პოპულარული კატეგორიები": მხოლოდ პანელში მონიშნული
      homeCategories: all.filter((c) => c.isFeatured).sort((a, b) => (homePosition(a) === homePosition(b) ? 0 : homePosition(a) - homePosition(b))),
      // footer-ისა და გვერდების ბმულები — მხოლოდ კატეგორიები პროდუქტებით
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
