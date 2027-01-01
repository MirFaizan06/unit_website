import { Bookmark } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/common/PageHeader';
import { PageLoading } from '@/components/common/PageLoading';
import { ViewTabs } from '@/components/common/ViewTabs';
import { Button } from '@/components/ui/button';
import { cardGrid, MaterialCard } from '@/features/catalogue/MaterialCard';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useLibrary, type LibraryKind } from './api';

export function SavedPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const kind: LibraryKind = params.get('view') === 'downloaded' ? 'downloaded' : 'saved';
  const library = useLibrary(kind);
  const empty = kind === 'saved' ? 'pages.savedEmpty' : 'pages.downloadedEmpty';
  usePageTitle(t('nav.saved'));
  return (
    <>
      <PageHeader title={t('nav.saved')} text={t('feed.savedIntro')} />
      <ViewTabs
        label={t('nav.saved')}
        current={kind}
        views={[
          { value: 'saved', label: t('nav.saved') },
          { value: 'downloaded', label: t('feed.downloaded') },
        ]}
      />
      {library.data ? (
        library.data.length === 0 ? (
          <EmptyState
            icon={Bookmark}
            title={t(`${empty}.title`)}
            text={t(`${empty}.text`)}
            action={
              <Button asChild>
                <Link to="/explore">{t('home.browseAll')}</Link>
              </Button>
            }
          />
        ) : (
          <ul className={cardGrid}>
            {library.data.map((material) => (
              <li key={material.id} className="min-w-0">
                <MaterialCard material={material} />
              </li>
            ))}
          </ul>
        )
      ) : library.isError ? (
        <EmptyState
          failed
          title={t('catalogue.failedTitle')}
          text={t('errors.generic')}
          action={<Button onClick={() => void library.refetch()}>{t('common.tryAgain')}</Button>}
        />
      ) : (
        <PageLoading />
      )}
    </>
  );
}
