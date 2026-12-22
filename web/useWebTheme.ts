import { useEffect, useState } from 'react';

export function useWebTheme() {
  const [theme, setTheme] = useState<'system'|'light'|'dark'>(() => {
    try { const value = localStorage.getItem('relay-appearance'); return value === 'light' || value === 'dark' ? value : 'system'; }
    catch { return 'system'; }
  });
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const change = () => setSystemDark(media.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  const dark = theme === 'dark' || theme === 'system' && systemDark;
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#141413' : '#f7f5f0');
    try { localStorage.setItem('relay-appearance', theme); } catch { /* Session appearance still works. */ }
  }, [theme, dark]);
  return { theme, dark, setTheme };
}
