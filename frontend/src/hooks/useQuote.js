import { useCallback, useEffect, useState } from 'react';
import api from '../api/axios';

export const lineKey = (l) => `${l.productId}:${l.variantId || ''}`;
export const toLines = (items) => items.map((i) => ({ productId: i.productId, variantId: i.variantId || null, quantity: i.quantity }));

/** სერვერის გათვლა: მიმდინარე ფასები, მარაგი, კომპლექტები, პრომოკოდი, მიწოდება. ძველი პასუხი ჩანს ახლის მოსვლამდე */
const useQuote = ({ items, promoCode = '', deliveryMethod, locationId, pickupLocationId, email, enabled = true }) => {
  const [state, setState] = useState({ quote: null, loading: false, error: false });
  const [attempt, setAttempt] = useState(0);
  const signature = items.length && enabled ? JSON.stringify({ items: toLines(items), promoCode, deliveryMethod, pickupLocationId, email, ...(locationId ? { destination: { locationId } } : {}) }) : '';

  useEffect(() => {
    if (!signature) {
      setState({ quote: null, loading: false, error: false });
      return undefined;
    }
    const controller = new AbortController();
    setState((s) => ({ ...s, loading: true }));
    const timer = setTimeout(() => {
      api.post('/cart-quote', JSON.parse(signature), { signal: controller.signal }).then(
        ({ data }) => setState({ quote: data, loading: false, error: false }),
        () => !controller.signal.aborted && setState((s) => ({ ...s, loading: false, error: true }))
      );
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [signature, attempt]);

  return { ...state, refresh: useCallback(() => setAttempt((n) => n + 1), []) };
};

/** კალათის ხაზები სერვერის მიმდინარე მონაცემებით */
export const withQuote = (items, quote) => {
  const byKey = new Map((quote?.lines || []).map((l) => [lineKey(l), l]));
  return items.map((i) => {
    const line = byKey.get(lineKey(i));
    if (!line) return i;
    const gone = line.issue?.code === 'UNAVAILABLE';
    return {
      ...i,
      issue: line.issue,
      available: line.available,
      ...(gone ? {} : { name: line.name, slug: line.slug, price: line.price, oldPrice: line.oldPrice, image: line.image || i.image, variantLabel: line.variantLabel, sku: line.sku }),
    };
  });
};

export default useQuote;
