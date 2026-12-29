import { useEffect, useState } from 'react';

const secondsLeft = (at, now) => Math.max(0, Math.ceil((at - now) / 1000));
export const formatClock = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

/**
 * დადასტურების კოდის ტაიმერები (ელ. ფოსტა და ტელეფონი). სერვერი აბრუნებს დარჩენილ წამებს და რჩება ჭეშმარიტების წყაროდ.
 * @param active კოდი გაგზავნილია — ათვლა საჭიროა
 */
const useCodeTimers = (active) => {
  const [timers, setTimers] = useState({ resendAt: 0, expiresAt: 0, validitySeconds: 180 });
  const [, setTick] = useState(0);
  const now = Date.now();
  // ყოველ წამში ხელახალი რენდერი მხოლოდ მაშინ, როცა ტაიმერი საჭიროა; დრო თავად რენდერში იკითხება
  const ticking = active || timers.resendAt > now;
  useEffect(() => {
    if (!ticking) return undefined;
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [ticking]);

  const applyTimers = (data) => {
    const at = Date.now();
    setTimers((prev) => ({
      resendAt: at + (data.resendAvailableInSeconds || 0) * 1000,
      expiresAt: data.expiresInSeconds !== undefined ? at + data.expiresInSeconds * 1000 : prev.expiresAt,
      validitySeconds: data.codeValiditySeconds || prev.validitySeconds,
    }));
  };
  return { timers, setTimers, applyTimers, resendIn: secondsLeft(timers.resendAt, now), expiresIn: secondsLeft(timers.expiresAt, now) };
};
export default useCodeTimers;
