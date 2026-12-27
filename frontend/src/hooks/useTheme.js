import { useEffect, useState } from 'react';

// საწყისი მნიშვნელობა დგინდება index.html-ში (ნაგულისხმევი — ღია)
const useTheme = () => {
  const [theme, setTheme] = useState(() => (document.documentElement.classList.contains('dark') ? 'dark' : 'light'));
  useEffect(() => {
    const sync = () => setTheme(document.documentElement.classList.contains('dark') ? 'dark' : 'light');
    window.addEventListener('themechange', sync);
    return () => window.removeEventListener('themechange', sync);
  }, []);
  const toggle = () => {
    const next = theme === 'light' ? 'dark' : 'light';
    document.documentElement.classList.toggle('dark', next === 'dark');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next === 'dark' ? '#181818' : '#ffffff');
    try {
      localStorage.setItem('theme', next);
    } catch {
      /* მხოლოდ ამ გვერდისთვის */
    }
    window.dispatchEvent(new Event('themechange'));
  };
  return [theme, toggle];
};
export default useTheme;
