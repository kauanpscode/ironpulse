import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { getDatabase } from '../database';
import { applyThemePalette, colors, type ThemeColors, type ThemeMode } from '../theme';
import { useAppContext } from './AppProvider';

const THEME_META_KEY = 'theme_mode';

interface ThemeContextValue {
  themeMode: ThemeMode;
  isDark: boolean;
  colors: ThemeColors;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  toggleTheme: () => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue>({
  themeMode: 'dark',
  isDark: true,
  colors,
  setThemeMode: async () => {},
  toggleTheme: async () => {},
});

export function ThemeProvider({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  const { isReady } = useAppContext();
  const [themeMode, setThemeModeState] = useState<ThemeMode>('dark');

  useEffect(() => {
    if (!isReady) return;
    let mounted = true;
    async function loadSavedTheme(): Promise<void> {
      try {
        const db = await getDatabase();
        const row = await db.getFirstAsync<{ value: string }>(
          `SELECT value FROM schema_meta WHERE key = ?`,
          [THEME_META_KEY]
        );
        const saved: ThemeMode = row?.value === 'light' ? 'light' : 'dark';
        applyThemePalette(saved);
        if (mounted) {
          setThemeModeState(saved);
        }
      } catch {
        applyThemePalette('dark');
      }
    }
    void loadSavedTheme();
    return () => {
      mounted = false;
    };
  }, [isReady]);

  const setThemeMode = useCallback(async (mode: ThemeMode) => {
    applyThemePalette(mode);
    setThemeModeState(mode);
    try {
      const db = await getDatabase();
      await db.runAsync(
        `INSERT OR REPLACE INTO schema_meta (key, value) VALUES (?, ?)`,
        [THEME_META_KEY, mode]
      );
    } catch {
      // Ignore persistence errors
    }
  }, []);

  const toggleTheme = useCallback(async () => {
    const next: ThemeMode = themeMode === 'dark' ? 'light' : 'dark';
    await setThemeMode(next);
  }, [themeMode, setThemeMode]);

  return (
    <ThemeContext.Provider
      value={{
        themeMode,
        isDark: themeMode === 'dark',
        colors,
        setThemeMode,
        toggleTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
