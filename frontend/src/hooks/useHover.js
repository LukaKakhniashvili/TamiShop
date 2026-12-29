import { useEffect, useState } from 'react';

const query = window.matchMedia('(hover: hover) and (pointer: fine)');

/** true — მოწყობილობას მაუსი აქვს; სენსორულ ეკრანზე hover-ით მართული ელემენტების ნაცვლად ჩამოსაშლელი ჩანს */
const useHover = () => {
  const [hover, setHover] = useState(query.matches);
  useEffect(() => {
    const sync = () => setHover(query.matches);
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);
  return hover;
};
export default useHover;
