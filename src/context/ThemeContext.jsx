import React, { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState } from 'react';
import {
  COLOR_THEMES,
  DEFAULT_COLOR_THEME_ID,
  getColorTheme,
} from '../themes';

const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem('skm_theme');
      if (saved === 'dark' || saved === 'light') return saved;
      if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        return 'dark';
      }
    } catch {
      // ignore
    }
    return 'light';
  });

  const [colorTheme, setColorThemeState] = useState(() => {
    try {
      const saved = localStorage.getItem('skm_color_theme');
      if (saved) return getColorTheme(saved).id;
    } catch {
      // ignore
    }
    return DEFAULT_COLOR_THEME_ID;
  });

  const isDark = theme === 'dark';

  const currentThemeConfig = useMemo(
    () => getColorTheme(colorTheme),
    [colorTheme]
  );

  const tokens = useMemo(
    () => (isDark ? currentThemeConfig.dark : currentThemeConfig.light),
    [currentThemeConfig, isDark]
  );

  useLayoutEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }

    root.setAttribute('data-color-theme', currentThemeConfig.id);

    if (tokens) {
      Object.entries(tokens).forEach(([cssVar, value]) => {
        root.style.setProperty(cssVar, value);
      });
    }

    try {
      localStorage.setItem('skm_theme', theme);
      localStorage.setItem('skm_color_theme', currentThemeConfig.id);
    } catch {
      // ignore
    }
  }, [theme, isDark, currentThemeConfig.id, tokens]);

  const toggleTheme = useCallback(
    () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark')),
    []
  );

  const setColorTheme = useCallback((nextId) => {
    setColorThemeState(getColorTheme(nextId).id);
  }, []);

  const value = useMemo(
    () => ({
      theme,
      setTheme,
      toggleTheme,
      isDark,
      colorTheme: currentThemeConfig.id,
      setColorTheme,
      currentThemeConfig,
      themes: COLOR_THEMES,
      tokens,
    }),
    [theme, toggleTheme, isDark, currentThemeConfig, setColorTheme, tokens]
  );

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
