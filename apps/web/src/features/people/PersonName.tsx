import { BadgeCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export function PersonName({ name, verified }: { name: string; verified: boolean }) {
  const { t } = useTranslation();
  return (
    <span className="inline-flex max-w-full items-center gap-1.5">
      <bdi className="min-w-0 break-words">{name}</bdi>
      {verified ? (
        <span title={t('people.verified')} className="shrink-0 text-primary">
          <BadgeCheck aria-hidden className="size-5" />
          <span className="sr-only">{t('people.verified')}</span>
        </span>
      ) : null}
    </span>
  );
}
