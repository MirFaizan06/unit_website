import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { cn } from '@/lib/utils';

export const legalPages = ['privacy', 'terms', 'guidelines'] as const;
export type LegalPageName = (typeof legalPages)[number];

const linkClass =
  'flex min-h-9 items-center text-muted-foreground underline underline-offset-4 hover:text-primary';

/** They open in a new tab, so a half-filled form stays as it is. */
export function LegalLinks({ className }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <nav aria-label={t('legal.links')} className={cn('flex flex-wrap gap-x-5 text-sm', className)}>
      {legalPages.map((page) => (
        <Link key={page} to={`/${page}`} target="_blank" className={linkClass}>
          {t(`legal.${page}`)}
        </Link>
      ))}
    </nav>
  );
}
