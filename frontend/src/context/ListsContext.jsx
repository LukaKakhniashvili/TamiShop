import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import api, { errorText } from '../api/axios';
import { t } from '../i18n';
import { clearViewed, syncViewed } from '../utils/activity';
import { readStore, writeStore } from '../utils/storage';
import { useAuth } from './AuthContext';
import { useStore } from './StoreContext';
import { useToast } from './UIContext';

const ListsContext = createContext(null);
export const COMPARE_MAX = 4;

/** სურვილები (სტუმარი — ბრაუზერში, ავტორიზებული — ანგარიშზე) და შედარება (ბრაუზერში) */
export const ListsProvider = ({ children }) => {
  const toast = useToast();
  const { user, loading } = useAuth();
  const { rootOf, settings } = useStore();
  const { wishlist: wishlistEnabled, comparison: compareEnabled } = settings.features;
  const [wishlist, setWishlist] = useState(() => readStore('wishlist', []));
  const [compare, setCompare] = useState(() => readStore('compare', []));
  const userId = user?._id;

  // შესვლისას სტუმრის სია ემატება ანგარიშს (დუბლიკატებს სერვერი გამორიცხავს) და ბრაუზერიდან იშლება
  useEffect(() => {
    if (loading) return;
    if (!userId) {
      setWishlist(readStore('wishlist', []));
      if (readStore('viewedOwner', '')) {
        writeStore('viewedOwner', null);
        clearViewed();
      }
      return;
    }
    writeStore('viewedOwner', userId);
    syncViewed().catch(() => {});
    if (!wishlistEnabled) return;
    api
      .post('/wishlist-add', { ids: readStore('wishlist', []) })
      .then(({ data }) => {
        setWishlist(data.ids);
        writeStore('wishlist', null);
      })
      .catch(() => {});
  }, [userId, loading, wishlistEnabled]);

  useEffect(() => writeStore('compare', compare), [compare]);

  const toggleWishlist = useCallback(
    async (product) => {
      const id = product._id;
      const has = wishlist.includes(id);
      const next = has ? wishlist.filter((x) => x !== id) : [...wishlist, id];
      setWishlist(next);
      if (!has) toast({ title: t('დაემატა სურვილებში'), description: product.name, action: { label: t('ნახვა'), to: '/wishlist' } });
      if (!userId) return writeStore('wishlist', next);
      try {
        const { data } = has ? await api.delete(`/wishlist-remove/${id}`) : await api.post('/wishlist-add', { ids: [id] });
        setWishlist(data.ids);
      } catch (err) {
        setWishlist(wishlist);
        toast({ type: 'error', title: errorText(err) });
      }
      return undefined;
    },
    [wishlist, userId, toast]
  );

  const toggleCompare = useCallback(
    (product) => {
      if (compare.some((c) => c.id === product._id)) return setCompare(compare.filter((c) => c.id !== product._id));
      const root = product.rootCategory || rootOf(product.category?._id || product.category)?._id || null;
      if (compare.length && compare[0].root !== root) {
        return toast({
          type: 'error',
          title: t('შედარება შეუძლებელია'),
          description: t('შესადარებელია მხოლოდ ერთი კატეგორიის პროდუქტები. ჯერ გაასუფთავეთ სია.'),
          action: { label: t('შედარება'), to: '/compare' },
        });
      }
      if (compare.length >= COMPARE_MAX) {
        return toast({ type: 'error', title: t('შესაძლებელია მაქსიმუმ {n} პროდუქტის შედარება', { n: COMPARE_MAX }), action: { label: t('შედარება'), to: '/compare' } });
      }
      setCompare([...compare, { id: product._id, root }]);
      return toast({ title: t('დაემატა შედარებაში'), description: product.name, action: { label: t('შედარება'), to: '/compare' } });
    },
    [compare, rootOf, toast]
  );

  const value = useMemo(
    () => ({
      wishlistEnabled,
      compareEnabled,
      wishlist,
      inWishlist: (id) => wishlist.includes(id),
      toggleWishlist,
      compare: compare.map((c) => c.id),
      inCompare: (id) => compare.some((c) => c.id === id),
      toggleCompare,
      removeCompare: (id) => setCompare((prev) => prev.filter((c) => c.id !== id)),
      clearCompare: () => setCompare([]),
    }),
    [wishlist, compare, toggleWishlist, toggleCompare, wishlistEnabled, compareEnabled]
  );
  return <ListsContext.Provider value={value}>{children}</ListsContext.Provider>;
};

export const useLists = () => useContext(ListsContext);
