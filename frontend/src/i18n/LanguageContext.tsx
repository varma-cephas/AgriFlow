import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { accountApi } from '../api/accountApi';
import { useAuth } from '../context/AuthContext';
import { en, type MessageKey } from './en';
import { rw } from './rw';

// Small translation layer: English is the source and the fallback, Kinyarwanda overrides what it has.
// Farmers' choice is saved to their profile; everyone else's stays in this browser.

export type Language = 'en' | 'rw';

export const LANGUAGES: { code: Language; label: string; short: string }[] = [
  { code: 'rw', label: 'Kinyarwanda', short: 'RW' },
  { code: 'en', label: 'English', short: 'EN' },
];

const STORAGE_KEY = 'agriflow_language';
const dictionaries: Record<Language, Partial<Record<MessageKey, string>>> = { en, rw };

// Profile values are Kinyarwanda | English | French; French has no screens yet, so it shows English
const fromProfile = (value?: string | null): Language | null =>
  value === 'Kinyarwanda' ? 'rw' : value === 'English' || value === 'French' ? 'en' : null;
const toProfile = (lang: Language) => (lang === 'rw' ? 'Kinyarwanda' : 'English');

const readStored = (): Language => {
  const stored = localStorage.getItem(STORAGE_KEY);
  return stored === 'rw' || stored === 'en' ? stored : 'en';
};

export type TranslateVars = Record<string, string | number>;

interface LanguageContextValue {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: MessageKey, vars?: TranslateVars) => string;
  /** For toLocaleDateString / Intl: rw-RW or en-GB */
  locale: string;
}

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, profile } = useAuth();
  const [language, setLanguageState] = useState<Language>(readStored);

  const isFarmer = user?.role === 'Farmer';
  const savedLanguage = fromProfile(profile?.farmerProfile?.preferredLanguage);

  // A farmer's saved language wins once their profile loads (also on a new device)
  useEffect(() => {
    if (isFarmer && savedLanguage) {
      setLanguageState(savedLanguage);
      localStorage.setItem(STORAGE_KEY, savedLanguage);
    }
  }, [isFarmer, savedLanguage]);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const setLanguage = useCallback(
    (lang: Language) => {
      setLanguageState(lang);
      localStorage.setItem(STORAGE_KEY, lang);
      if (isFarmer) void accountApi.setLanguage(toProfile(lang)).catch(() => undefined);
    },
    [isFarmer]
  );

  const t = useCallback(
    (key: MessageKey, vars?: TranslateVars) => {
      return fill(dictionaries[language][key] ?? en[key] ?? key, vars);
    },
    [language]
  );

  const locale = language === 'rw' ? 'rw-RW' : 'en-GB';
  const value = useMemo(() => ({ language, setLanguage, t, locale }), [language, setLanguage, t, locale]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

const fill = (text: string, vars?: TranslateVars) =>
  vars ? text.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match)) : text;

// Outside a provider (e.g. a component rendered on its own in a test) everything shows in English
const englishOnly: LanguageContextValue = {
  language: 'en',
  setLanguage: () => undefined,
  t: (key, vars) => fill(en[key] ?? key, vars),
  locale: 'en-GB',
};

export function useT() {
  return useContext(LanguageContext) ?? englishOnly;
}
