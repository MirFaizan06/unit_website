import i18n from 'i18next';
import { initReactI18next, useTranslation } from 'react-i18next';
import { en } from './en';
import {
  applyDocumentLocale,
  defaultLocale,
  isLocale,
  readStoredLocale,
  storeLocale,
  type Locale,
} from './locales';
import { ur } from './ur';

const initial = readStoredLocale();
applyDocumentLocale(initial);

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, ur: { translation: ur } },
  lng: initial,
  fallbackLng: defaultLocale,
  interpolation: { escapeValue: false },
  initAsync: false,
});

i18n.on('languageChanged', (language) => {
  if (isLocale(language)) {
    applyDocumentLocale(language);
    storeLocale(language);
  }
});

export function useLocale(): [Locale, (locale: Locale) => void] {
  const { i18n: instance } = useTranslation();
  const current = isLocale(instance.language) ? instance.language : defaultLocale;
  return [current, (locale) => void instance.changeLanguage(locale)];
}

export { i18n };
