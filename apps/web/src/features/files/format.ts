import { useLocale } from '@/i18n';
import { locales } from '@/i18n/locales';

export function useFormat() {
  const [locale] = useLocale();
  const tag = locales[locale].format;
  return {
    number: (value: number) => new Intl.NumberFormat(tag).format(value),
    percent: (part: number) => new Intl.NumberFormat(tag, { style: 'percent' }).format(part),
    date: (value: string) =>
      new Intl.DateTimeFormat(tag, { dateStyle: 'medium' }).format(new Date(value)),
    dateTime: (value: string) =>
      new Intl.DateTimeFormat(tag, { dateStyle: 'medium', timeStyle: 'short' }).format(
        new Date(value),
      ),
    /** "3 days ago" for a month, then the date. */
    ago: (value: string) => {
      const minutes = Math.round((new Date(value).getTime() - Date.now()) / 60_000);
      const relative = new Intl.RelativeTimeFormat(tag, { numeric: 'auto' });
      if (minutes > -60) return relative.format(Math.min(minutes, 0), 'minute');
      if (minutes > -60 * 24) return relative.format(Math.round(minutes / 60), 'hour');
      const days = Math.round(minutes / 60 / 24);
      if (days > -30) return relative.format(days, 'day');
      return new Intl.DateTimeFormat(tag, { dateStyle: 'medium' }).format(new Date(value));
    },
    size: (bytes: number) =>
      new Intl.NumberFormat(tag, {
        style: 'unit',
        unit: 'megabyte',
        maximumFractionDigits: 1,
        minimumFractionDigits: 1,
      }).format(Math.max(bytes / 1_000_000, 0.1)),
  };
}
