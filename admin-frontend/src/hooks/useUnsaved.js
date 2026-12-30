import { useEffect } from 'react';

/** შეუნახავი ცვლილებებისას ბრაუზერი გვერდის დახურვამდე ეკითხება */
export const useUnsaved = (dirty) => {
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
};
