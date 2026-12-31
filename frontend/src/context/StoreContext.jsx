import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import api, { MAINTENANCE } from '../api/axios';
import { LANGUAGES, hasSavedLanguage, lang, setLanguage } from '../i18n';
import { imageUrl } from '../utils/image';

const StoreContext = createContext(null);
// პარამეტრების ჩატვირთვამდე (ან შეცდომისას) ყველა მოდული ჩანს: შეზღუდვას მაინც სერვერი ამოწმებს
const EMPTY_SETTINGS = {
  contact: {}, social: {}, general: {}, topBarText: '', deliveryMethods: [], pickupLocations: [], pages: [], availablePages: [], hasFaq: false, commerce: {}, maintenance: { active: false },
  features: { wishlist: true, reviews: true, promotions: true, comparison: true, pickup: true, returns: false, notifications: true },
  alerts: { backInStock: false, priceDrop: false },
};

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

  const { active: maintenance } = settings.maintenance;
  // ტექნიკური რეჟიმი: 503 პასუხზე ეკრანი მაშინვე ჩანს, დასრულება კი წუთში ერთხელ მოწმდება
  useEffect(() => {
    if (maintenance) {
      const timer = setInterval(reload, STALE_MS);
      return () => clearInterval(timer);
    }
    const onMaintenance = () => Date.now() - loadedAt.current > 3000 && reload();
    window.addEventListener(MAINTENANCE, onMaintenance);
    return () => window.removeEventListener(MAINTENANCE, onMaintenance);
  }, [maintenance, reload]);

  const { favicon, defaultLanguage } = settings.general;
  useEffect(() => {
    if (!favicon) return;
    document.head.querySelectorAll('link[rel="icon"]').forEach((el) => el.remove());
    document.head.append(Object.assign(document.createElement('link'), { rel: 'icon', href: imageUrl(favicon) }));
  }, [favicon]);
  // პირველი ვიზიტი: მაღაზიის ნაგულისხმევი ენა. მომხმარებლის არჩევანი ყოველთვის უპირატესია
  useEffect(() => {
    if (LANGUAGES[defaultLanguage] && defaultLanguage !== lang && !hasSavedLanguage) setLanguage(defaultLanguage);
  }, [defaultLanguage]);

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
