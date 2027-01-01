import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadMore } from '@/components/common/LoadMore';
import { PageLoading } from '@/components/common/PageLoading';
import { Button } from '@/components/ui/button';
import { cardGrid, MaterialCard } from '@/features/catalogue/MaterialCard';
import { usePeopleMaterials } from './api';

export function PersonMaterials({ person, empty }: { person: string | null; empty: ReactNode }) {
  const { t } = useTranslation();
  const query = usePeopleMaterials(person);
  const items = query.data?.pages.flat() ?? [];
  if (query.isPending) return <PageLoading />;
  if (items.length === 0 && query.isError) {
    return (
      <EmptyState
        failed
        title={t('catalogue.failedTitle')}
        text={t('errors.generic')}
        action={<Button onClick={() => void query.refetch()}>{t('common.tryAgain')}</Button>}
      />
    );
  }
  if (items.length === 0) return empty;
  return (
    <>
      <ul className={cardGrid}>
        {items.map((material) => (
          <li key={material.id} className="min-w-0">
            <MaterialCard material={material} />
          </li>
        ))}
      </ul>
      <LoadMore shown={items.length} query={query} />
    </>
  );
}
