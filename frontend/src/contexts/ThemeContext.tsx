import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type ThemeName = 'manila' | 'noturno';
export type ThemePreference = 'auto' | ThemeName;

export const THEME_KEY = 'escalas-theme';

interface ThemeContextValue {
  /** Preferência escolhida pela pessoa: automático (aparelho), manila ou noturno. */
  preference: ThemePreference;
  /** Tema efetivamente aplicado na tela. */
  theme: ThemeName;
  setPreference: (pref: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

function systemTheme(): ThemeName {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'noturno' : 'manila';
}

function initialPreference(): ThemePreference {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'manila' || saved === 'noturno' || saved === 'auto') return saved;
  } catch {
    // localStorage indisponível: segue o aparelho.
  }
  return 'auto';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(initialPreference);
  const [system, setSystem] = useState<ThemeName>(() =>
    typeof window === 'undefined' ? 'manila' : systemTheme(),
  );

  const theme: ThemeName = preference === 'auto' ? system : preference;

  // Acompanha a troca de tema do aparelho enquanto a preferência for automática.
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setSystem(mq.matches ? 'noturno' : 'manila');
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const setPreference = useCallback((pref: ThemePreference) => {
    setPreferenceState(pref);
    try {
      localStorage.setItem(THEME_KEY, pref);
    } catch {
      // Sem persistência, a escolha vale só para esta sessão.
    }
  }, []);

  const value = useMemo(
    () => ({ preference, theme, setPreference }),
    [preference, theme, setPreference],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme deve ser usado dentro de ThemeProvider');
  return ctx;
}
