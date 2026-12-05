import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';

type Catalog = Record<string, string>;
type Params = Record<string, string | number>;
type Translate = (key: string, params?: Params) => string;

const catalogs = Object.fromEntries(Object.entries(
  import.meta.glob<Catalog>('./locales/*.json', { eager: true, import: 'default' }),
).map(([path, catalog]) => [path.split('/').at(-1)!.replace('.json', ''), catalog]));
export const languages = Object.keys(catalogs).sort();

function preferredLanguage() {
  const saved = localStorage.getItem('launchspan-language');
  const preferences = [saved, ...navigator.languages].filter((value): value is string => !!value);
  for (const preference of preferences) {
    if (languages.includes(preference)) return preference;
    const language = preference.split('-')[0];
    if (languages.includes(language)) return language;
  }
  return 'en';
}

const LocaleContext = createContext<{ locale: string; setLocale: (value: string) => void; t: Translate }>({
  locale: 'en', setLocale: () => {}, t: key => key,
});

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState(preferredLanguage);
  useEffect(() => {
    document.documentElement.lang = locale;
    localStorage.setItem('launchspan-language', locale);
  }, [locale]);
  const value = useMemo(() => ({
    locale,
    setLocale,
    t: (key: string, params: Params = {}) =>
      (catalogs[locale]?.[key] ?? catalogs.en?.[key] ?? key).replace(/\{(\w+)\}/g, (token, param: string) => String(params[param] ?? token)),
  }), [locale]);
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export const useLocale = () => useContext(LocaleContext);
