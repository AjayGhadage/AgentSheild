import React, { createContext, useContext, useEffect, useState } from 'react';

const ThemeContext = createContext(null);

function computeIsDark(preference) {
  const systemDark = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  return preference === 'dark' || (preference === 'system' && systemDark);
}

export function ThemeProvider({ children }) {
  const [preference, setPreference] = useState(() => localStorage.getItem('agentshield_theme') || 'system');
  const [isDark, setIsDark] = useState(() => computeIsDark(localStorage.getItem('agentshield_theme') || 'system'));

  useEffect(() => {
    const apply = () => {
      const dark = computeIsDark(preference);
      setIsDark(dark);
      document.documentElement.classList.toggle('dark', dark);
    };
    apply();
    localStorage.setItem('agentshield_theme', preference);

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [preference]);

  const toggleTheme = () => setPreference(isDark ? 'light' : 'dark');

  return (
    <ThemeContext.Provider value={{ preference, setPreference, isDark, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);
