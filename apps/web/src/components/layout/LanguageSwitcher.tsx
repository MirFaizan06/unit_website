import { useTranslation } from 'react-i18next';
import { useLocale } from '@/i18n';
import { locales, type Locale } from '@/i18n/locales';
import { cn } from '@/lib/utils';

export function LanguageSwitcher({ className }: { className?: string }) {
  const { t } = useTranslation();
  const [current, setLocale] = useLocale();
  return (
    <div
      role="group"
      aria-label={t('common.language')}
      className={cn('flex w-fit rounded-xl border p-0.5', className)}
    >
      {(Object.keys(locales) as Locale[]).map((locale) => (
        <button
          key={locale}
          type="button"
          lang={locales[locale].tag}
          aria-pressed={locale === current}
          onClick={() => setLocale(locale)}
          className={cn(
            // System font: showing the word اردو should not download the Urdu font on English pages.
            'h-10.5 min-w-11 rounded-[0.625rem] px-3 font-[system-ui] text-sm',
            locale === current ? 'bg-foreground text-background' : 'hover:bg-accent',
          )}
        >
          {locales[locale].label}
        </button>
      ))}
    </div>
  );
}
