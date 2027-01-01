import { useTranslation } from 'react-i18next';
import type { MaterialType } from './api';

export const isPractice = (type: MaterialType) => type === 'model_paper' || type === 'mock_test';

export function TypeBadge({ type }: { type: MaterialType }) {
  const { t } = useTranslation();
  return (
    <span className="flex flex-wrap items-center gap-2 text-sm font-semibold">
      <span className="rounded-full bg-secondary px-3 py-0.5 text-foreground">
        {t(`types.${type}`)}
      </span>
      {isPractice(type) ? (
        <span className="rounded-full bg-foreground px-3 py-0.5 text-background">
          {t('home.unofficial')}
        </span>
      ) : null}
    </span>
  );
}
