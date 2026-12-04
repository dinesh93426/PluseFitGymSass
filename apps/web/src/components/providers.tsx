'use client';

import React, { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { COMMON_STRINGS, LOCALES, type SupportedLocale } from '@fitledger/shared';

interface UiPreferencesContextValue {
  locale: SupportedLocale;
  setLocale: (next: SupportedLocale) => void;
  t: (key: string) => string;
  dark: boolean;
  toggleDark: () => void;
  activeBranchId: string | 'ALL';
  setActiveBranchId: (id: string | 'ALL') => void;
}

const UiPreferencesContext = createContext<UiPreferencesContextValue | null>(null);

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
          },
        },
      }),
  );

  const [locale, setLocaleState] = useState<SupportedLocale>('en');
  const [dark, setDark] = useState(false);
  const [activeBranchId, setActiveBranchId] = useState<string | 'ALL'>('ALL');

  useEffect(() => {
    const savedLocale = window.localStorage.getItem('fitledger_locale') as SupportedLocale | null;
    if (savedLocale && savedLocale in LOCALES) {
      setLocaleState(savedLocale);
    }
    const savedDark = window.localStorage.getItem('fitledger_dark') === 'true';
    setDark(savedDark);
  }, []);

  useEffect(() => {
    const meta = LOCALES[locale];
    document.documentElement.lang = meta.code;
    document.documentElement.dir = meta.dir;
    window.localStorage.setItem('fitledger_locale', locale);
  }, [locale]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    window.localStorage.setItem('fitledger_dark', String(dark));
  }, [dark]);

  const setLocale = (next: SupportedLocale) => setLocaleState(next);
  const toggleDark = () => setDark((prev) => !prev);
  const t = (key: string) => COMMON_STRINGS[locale]?.[key] ?? COMMON_STRINGS.en[key] ?? key;

  return (
    <QueryClientProvider client={queryClient}>
      <UiPreferencesContext.Provider
        value={{ locale, setLocale, t, dark, toggleDark, activeBranchId, setActiveBranchId }}
      >
        {children}
      </UiPreferencesContext.Provider>
    </QueryClientProvider>
  );
}

export function useUiPreferences() {
  const ctx = useContext(UiPreferencesContext);
  if (!ctx) throw new Error('useUiPreferences must be used within Providers');
  return ctx;
}

