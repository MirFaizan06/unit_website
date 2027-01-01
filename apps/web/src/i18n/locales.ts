/** `format` is for dates and numbers. Urdu keeps Latin digits, matching years and paper codes. */
export const locales = {
  en: { label: 'English', tag: 'en-IN', format: 'en-IN', dir: 'ltr' },
  ur: { label: 'اردو', tag: 'ur-IN', format: 'ur-IN-u-nu-latn', dir: 'rtl' },
} as const;

export type Locale = keyof typeof locales;
export const defaultLocale: Locale = 'en';

const STORAGE_KEY = 'arp.locale';

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && Object.hasOwn(locales, value);
}

/** English unless the person has chosen otherwise; the browser language is not used to guess. */
export function readStoredLocale(): Locale {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return isLocale(stored) ? stored : defaultLocale;
  } catch {
    return defaultLocale;
  }
}

export function storeLocale(locale: Locale) {
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // Storage can be blocked. The choice then lasts until the page is reloaded.
  }
}

export function applyDocumentLocale(locale: Locale) {
  document.documentElement.lang = locales[locale].tag;
  document.documentElement.dir = locales[locale].dir;
}
