import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadMore } from '@/components/common/LoadMore';
import { Button } from '@/components/ui/button';
import { isConnected } from '@/features/auth/api';
import { useMaterials, type MaterialCardData } from './api';
import type { Filters } from './filters';
import { cardGrid, MaterialCard } from './MaterialCard';

type MaterialListProps = {
  filters: Filters;
  empty: ReactNode;
  limit?: number;
  paged?: boolean;
  /** Draws the loaded material in another way than as cards. */
  children?: (items: MaterialCardData[]) => ReactNode;
};

export function MaterialList({ filters, empty, limit, paged = true, children }: MaterialListProps) {
  const { t } = useTranslation();
  const list = useMaterials(filters, limit);
  const items = list.data?.pages.flat() ?? [];

  if (list.isPending) {
    return (
      <div role="status">
        <span className="sr-only">{t('common.loading')}</span>
        <div aria-hidden className={cardGrid}>
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="surface h-28 animate-pulse bg-primary-soft" />
          ))}
        </div>
      </div>
    );
  }
  if (items.length === 0 && list.isError) {
    return (
      <EmptyState
        failed
        title={t('catalogue.failedTitle')}
        text={t(isConnected ? 'errors.generic' : 'catalogue.notConnected')}
        action={
          isConnected ? (
            <Button onClick={() => void list.refetch()}>{t('common.tryAgain')}</Button>
          ) : null
        }
      />
    );
  }
  if (items.length === 0) return empty;
  if (children) return children(items);
  return (
    <>
      <ul className={cardGrid}>
        {items.map((material) => (
          <li key={material.id} className="min-w-0">
            <MaterialCard material={material} />
          </li>
        ))}
      </ul>
      {paged ? <LoadMore shown={items.length} query={list} /> : null}
    </>
  );
}
