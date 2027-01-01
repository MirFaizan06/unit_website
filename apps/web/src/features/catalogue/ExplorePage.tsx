import { SlidersHorizontal, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Chip, ChipGroup } from '@/components/common/Chip';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { usePageTitle } from '@/hooks/usePageTitle';
import { materialTypes } from './api';
import { FilterFields } from './FilterFields';
import { countFilters, noFilters, readFilters, writeFilters, type Filters } from './filters';
import { typeLooks } from './MaterialCover';
import { MaterialList } from './MaterialList';
import { SearchBox } from './SearchBox';
import { UniversityList } from './UniversityList';

export function ExplorePage() {
  const { t } = useTranslation();
  usePageTitle(t('nav.explore'));
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => readFilters(params), [params]);
  const active = countFilters(filters);

  const change = useCallback(
    (changes: Partial<Filters>, replace = false) =>
      setParams((current) => writeFilters({ ...readFilters(current), ...changes }), {
        replace,
        preventScrollReset: true,
      }),
    [setParams],
  );
  const search = useCallback((q: string) => change({ q }, true), [change]);
  const clear = () => change(noFilters);
  const filtered = active > 0 || filters.q !== '';

  return (
    <>
      <PageHeader title={t('nav.explore')} text={t('home.intro')}>
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <SearchBox value={filters.q} onSearch={search} />
          </div>
          <Dialog.Root>
            <Dialog.Trigger asChild>
              <Button variant="outline" size="lg">
                <SlidersHorizontal aria-hidden />
                <span className="max-sm:sr-only">
                  {active > 0
                    ? t('catalogue.filtersCount', { number: active })
                    : t('catalogue.filters')}
                </span>
                {active > 0 ? (
                  <span aria-hidden className="sm:hidden">
                    {active}
                  </span>
                ) : null}
              </Button>
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-40 bg-foreground/60" />
              <Dialog.Content
                aria-describedby={undefined}
                className="fixed inset-y-0 end-0 z-50 flex w-full max-w-sm flex-col overflow-hidden bg-card sm:rounded-s-3xl"
              >
                <div className="flex items-center justify-between border-b px-5 py-4">
                  <Dialog.Title className="text-2xl font-extrabold">
                    {t('catalogue.filters')}
                  </Dialog.Title>
                  <Dialog.Close asChild>
                    <Button variant="soft" size="icon" aria-label={t('common.close')}>
                      <X aria-hidden />
                    </Button>
                  </Dialog.Close>
                </div>
                <div className="flex-1 overflow-y-auto p-5">
                  <FilterFields filters={filters} onChange={change} />
                </div>
                <div className="flex gap-2 border-t p-5">
                  <Button
                    variant="outline"
                    className="flex-1"
                    disabled={active === 0}
                    onClick={() => change({ ...noFilters, q: filters.q })}
                  >
                    {t('catalogue.clear')}
                  </Button>
                  <Dialog.Close asChild>
                    <Button className="flex-1">{t('catalogue.showResults')}</Button>
                  </Dialog.Close>
                </div>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
        </div>
      </PageHeader>
      <ChipGroup label={t('catalogue.type')}>
        <Chip pressed={filters.type === null} onClick={() => change({ type: null })}>
          {t('feed.allTypes')}
        </Chip>
        {materialTypes.map((type) => {
          const Icon = typeLooks[type].icon;
          return (
            <Chip
              key={type}
              pressed={filters.type === type}
              onClick={() => change({ type: filters.type === type ? null : type })}
            >
              <Icon aria-hidden />
              {t(`feed.types.${type}`)}
            </Chip>
          );
        })}
      </ChipGroup>
      <div className="mt-6">
        <h2 className="sr-only">{t('catalogue.material')}</h2>
        <MaterialList
          filters={filters}
          empty={
            filtered ? (
              <EmptyState
                title={t('catalogue.noMatchTitle')}
                text={t('catalogue.noMatchText')}
                action={
                  <Button variant="outline" onClick={clear}>
                    {t('catalogue.clearAll')}
                  </Button>
                }
              />
            ) : (
              <EmptyState
                title={t('pages.exploreEmpty.title')}
                text={t('pages.exploreEmpty.text')}
              />
            )
          }
        />
      </div>
      {filtered ? null : <UniversityList className="mt-12" />}
    </>
  );
}
