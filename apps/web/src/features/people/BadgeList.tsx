import { CalendarCheck, FileHeart, HandHelping, ShieldCheck, Sprout } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Badge } from './api';

const icons = {
  first_contribution: Sprout,
  helpful_contributor: FileHeart,
  trusted_contributor: ShieldCheck,
  dedicated_learner: CalendarCheck,
  community_supporter: HandHelping,
};

export function BadgeList({ badges }: { badges: Badge[] }) {
  const { t } = useTranslation();
  if (badges.length === 0) return null;
  return (
    <section>
      <h2 className="mb-3 text-2xl font-extrabold">{t('badges.title')}</h2>
      <ul className="flex flex-wrap gap-3">
        {badges.map(({ code, threshold }) => {
          const Icon = icons[code];
          return (
            <li key={code} className="flex items-start gap-3 surface p-4">
              <span aria-hidden className="tile">
                <Icon className="size-5" />
              </span>
              <div>
                <p className="font-bold">{t(`badges.names.${code}`)}</p>
                <p className="text-sm text-muted-foreground">
                  {t(`badges.rules.${code}`, { number: threshold })}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-sm text-muted-foreground">{t('badges.note')}</p>
    </section>
  );
}
