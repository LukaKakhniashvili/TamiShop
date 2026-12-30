import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import api from '../api/axios';
import useQuote, { lineKey, toLines, withQuote } from '../hooks/useQuote';
import { t } from '../i18n';
import { productImages } from '../utils/image';
import { readStore, writeStore } from '../utils/storage';
import { useAuth } from './AuthContext';
import { useStore } from './StoreContext';
import { useToast } from './UIContext';

const CartContext = createContext(null);
const MAX_QUANTITY = 99;

/** პროდუქტი (და ვარიანტი) → კალათის ხაზი. ფასი მხოლოდ საჩვენებელია — საბოლოოს სერვერი ითვლის */
export const cartLine = (product, { quantity = 1, variant } = {}) => {
  const source = variant || product;
  return {
    productId: product._id,
    variantId: variant?._id || null,
    slug: product.slug,
    name: product.name,
    variantLabel: (variant?.options || []).map((o) => o.value).join(' / '),
    price: source.price,
    oldPrice: source.oldPrice > source.price ? source.oldPrice : null,
    sku: variant?.sku || product.sku || '', // მხოლოდ საჩვენებლად
    image: variant?.images?.[0] || productImages(product)[0] || '',
    quantity,
  };
};
const stockLimit = (product, variant, max) => Math.min(max, (variant || product).stockQuantity ?? max);

export const CartProvider = ({ children }) => {
  const toast = useToast();
  const { user, loading: authLoading } = useAuth();
  const { settings } = useStore();
  const maxQuantity = settings.commerce.maxItemQuantity || MAX_QUANTITY;
  // პარამეტრებში გამორთული სტუმრის კალათა: დამატებასაც და გათვლასაც ანგარიში სჭირდება
  const loginRequired = settings.commerce.guestCart === false && !user && !authLoading;
  const [items, setItems] = useState(() => readStore('cart', []).filter((i) => i?.productId && i.quantity > 0));
  const [promoCode, setPromoCode] = useState(() => readStore('promoCode', ''));
  const [open, setOpen] = useState(false);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const signature = JSON.stringify(toLines(items));
  useEffect(() => writeStore('cart', items), [items]);
  useEffect(() => writeStore('promoCode', promoCode || null), [promoCode]);

  // ---- ანგარიშთან სინქრონიზაცია.
  // პირველი შესვლა: სტუმრის კალათა ერთიანდება ანგარიშისასთან (უფრო დიდი რაოდენობა). შემდეგ ანგარიშის ასლია
  // მთავარი, გარდა შემთხვევისა, როცა ბოლო ცვლილება ვერ გაიგზავნა (dirty).
  const saved = useRef(null); // სერვერზე არსებული მდგომარეობა; null — ჯერ არ არის სინქრონიზებული
  const userId = user?._id;
  useEffect(() => {
    if (authLoading) return undefined;
    const sync = readStore('cartSync', {});
    if (!userId) {
      saved.current = null;
      if (sync.owner) {
        writeStore('cartSync', null);
        setItems([]);
        setPromoCode('');
      }
      return undefined;
    }
    let cancelled = false;
    const sent = JSON.stringify(toLines(itemsRef.current));
    const lines = toLines(itemsRef.current);
    const request =
      sync.owner !== userId
        ? api.post('/cart-merge', { items: lines })
        : sync.dirty
          ? api.put('/cart-save', { items: lines })
          : api.post('/cart-merge', { items: [] });
    request
      .then(({ data }) => {
        if (cancelled) return;
        writeStore('cartSync', { owner: userId });
        saved.current = JSON.stringify(toLines(data.items));
        // მოთხოვნის დროს კალათა შეიცვალა — რჩება ლოკალური და შეინახება შემდეგ ეფექტში
        if (JSON.stringify(toLines(itemsRef.current)) !== sent) return setItems((prev) => [...prev]);
        setItems((prev) => {
          const known = new Map(prev.map((i) => [lineKey(i), i]));
          return data.items.map((l) => ({ name: '', price: 0, image: '', ...known.get(lineKey(l)), ...l }));
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [userId, authLoading]);

  useEffect(() => {
    if (!userId || saved.current === null || saved.current === signature) return undefined;
    writeStore('cartSync', { owner: userId, dirty: true });
    const timer = setTimeout(() => {
      api
        .put('/cart-save', { items: JSON.parse(signature) })
        .then(() => {
          saved.current = signature;
          writeStore('cartSync', { owner: userId });
        })
        .catch(() => {});
    }, 500);
    return () => clearTimeout(timer);
  }, [items, signature, userId]);

  const { quote, loading, error, refresh } = useQuote({ items, promoCode, enabled: !loginRequired });
  const lines = useMemo(() => withQuote(items, quote), [items, quote]);

  const removeFromCart = useCallback((key) => setItems((prev) => prev.filter((i) => lineKey(i) !== key)), []);
  const updateQuantity = useCallback(
    (key, quantity) =>
      setItems((prev) => (quantity < 1 ? prev.filter((i) => lineKey(i) !== key) : prev.map((i) => (lineKey(i) === key ? { ...i, quantity: Math.min(maxQuantity, quantity) } : i)))),
    [maxQuantity]
  );
  const clearCart = useCallback(() => {
    setItems([]);
    setPromoCode('');
  }, []);

  const addToCart = useCallback(
    (product, { quantity = 1, variant, silent = false } = {}) => {
      if (loginRequired) {
        toast({ type: 'info', title: t('კალათის გამოსაყენებლად შედით ანგარიშში.'), action: { label: t('შესვლა'), to: '/login' } });
        return false;
      }
      const line = cartLine(product, { quantity, variant });
      const key = lineKey(line);
      const limit = stockLimit(product, variant, maxQuantity);
      const existing = itemsRef.current.find((i) => lineKey(i) === key)?.quantity || 0;
      if (existing + quantity > limit) {
        toast({ type: 'error', title: t('მოთხოვნილი რაოდენობა მარაგში არ არის.'), description: [t('მარაგშია მხოლოდ {n} ცალი', { n: limit }), existing && t('კალათაში უკვე გაქვთ {n}', { n: existing })].filter(Boolean).join('. ') });
        return false;
      }
      setItems((prev) => {
        const found = prev.some((i) => lineKey(i) === key);
        return found ? prev.map((i) => (lineKey(i) === key ? { ...i, ...line, quantity: i.quantity + quantity } : i)) : [...prev, line];
      });
      if (!silent) {
        toast({
          title: t('დაემატა კალათაში'),
          description: [quantity > 1 && `${quantity} ×`, line.name, line.variantLabel && `(${line.variantLabel})`].filter(Boolean).join(' '),
          image: line.image || undefined,
          action: { label: t('კალათა'), onClick: () => setOpen(true) },
        });
      }
      return true;
    },
    [toast, loginRequired, maxQuantity]
  );

  /** მზა ხაზები (განმეორებითი შეკვეთა): სახელსა და ფასს სერვერის გათვლა შეავსებს */
  const addLines = useCallback(
    (lines) =>
      setItems((prev) => {
        const next = new Map(prev.map((i) => [lineKey(i), i]));
        lines.forEach((l) => {
          const known = next.get(lineKey(l));
          next.set(lineKey(l), { name: '', price: 0, image: '', ...known, ...l, variantId: l.variantId || null, quantity: Math.min(maxQuantity, (known?.quantity || 0) + l.quantity) });
        });
        return [...next.values()];
      }),
    [maxQuantity]
  );

  const totalItems = items.reduce((sum, i) => sum + i.quantity, 0);
  const value = {
    items: lines,
    totalItems,
    // სერვერის გათვლამდე — სავარაუდო ჯამი ლოკალური ფასებით
    subtotal: quote ? quote.itemsTotal : lines.reduce((sum, i) => sum + i.quantity * i.price, 0),
    quote,
    quoteLoading: loading,
    quoteError: error,
    refreshQuote: refresh,
    loginRequired,
    promoCode,
    setPromoCode,
    addToCart,
    addLines,
    removeFromCart,
    updateQuantity,
    clearCart,
    drawerOpen: open,
    setDrawerOpen: setOpen,
  };
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
};

export const useCart = () => useContext(CartContext);
export { lineKey };
