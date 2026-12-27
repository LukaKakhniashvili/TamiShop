import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * მოთხოვნა ავტომატური გაუქმებით (გვერდის დატოვება / პარამეტრების შეცვლა).
 * @param load    (signal) => Promise<data>
 * @param key     სტრიქონი — ცვლილებისას თავიდან იტვირთება; null — ჯერ არ იტვირთება
 * @param keep    ძველი მონაცემი ჩანს, სანამ ახალი ჩაიტვირთება
 */
export const useRequest = (load, key = '', { keep = false } = {}) => {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const [attempt, setAttempt] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    if (key === null) return undefined;
    const controller = new AbortController();
    setState((s) => ({ data: keep ? s.data : null, error: null, loading: true }));
    loadRef.current(controller.signal).then(
      (data) => !controller.signal.aborted && setState({ data, error: null, loading: false }),
      (error) => !controller.signal.aborted && setState({ data: null, error, loading: false })
    );
    return () => controller.abort();
  }, [key, attempt, keep]);

  const setData = useCallback((data) => setState({ data, error: null, loading: false }), []);
  return { ...state, reload: useCallback(() => setAttempt((n) => n + 1), []), setData };
};
