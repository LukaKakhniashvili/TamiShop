import { useRef } from 'react';

/** ჰორიზონტალური გადასმა; onSwipe(1) — შემდეგი, onSwipe(-1) — წინა */
const useSwipe = (onSwipe) => {
  const start = useRef(null);
  return {
    onTouchStart: (e) => (start.current = e.touches.length === 1 ? e.touches[0] : null),
    onTouchEnd: (e) => {
      if (!start.current) return;
      const dx = e.changedTouches[0].clientX - start.current.clientX;
      const dy = e.changedTouches[0].clientY - start.current.clientY;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) onSwipe(dx < 0 ? 1 : -1);
    },
  };
};
export default useSwipe;
