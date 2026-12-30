import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

/** გახსნილი ჩანაწერი მისამართში (?open=<id>): ბმული, უკან დაბრუნება და გვერდის განახლება იმავე ჩანაწერს ხსნის */
export const useOpen = (name = 'open') => {
  const [params, setParams] = useSearchParams();
  const set = useCallback((id) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    if (id) next.set(name, id);
    else next.delete(name);
    return next;
  }, { replace: !id }), [setParams, name]);
  return [params.get(name), set];
};
