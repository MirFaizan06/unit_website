import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/common/PageHeader';
import { PageLoading } from '@/components/common/PageLoading';
import { Button } from '@/components/ui/button';
import { useStocked } from '@/features/institutions/api';
import { useColleges } from '@/features/taxonomy/api';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useInstitution } from './api';
import { noFilters } from './filters';
import { MaterialList } from './MaterialList';

function LinkedColleges({ universityId }: { universityId: string }) {
  const { t } = useTranslation();
  const stocked = useStocked();
  const linked = stocked('colleges', useColleges(universityId).data).filter(
    (item) => item.link === 'linked',
  );
  if (linked.length === 0) return null;
  return (
    <section className="mt-8">
      <h2 className="text-2xl font-extrabold">{t('place.linked')}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t('catalogue.linksIncomplete')}</p>
      <ul className="mt-3 flex flex-wrap gap-2">
        {linked.map((college) => (
          <li key={college.id}>
            <Link
              to={`/colleges/${college.slug}`}
              className="inline-flex min-h-11 items-center rounded-3xl border bg-card px-4 py-2.5 text-sm font-semibold hover:border-foreground"
            >
              <bdi>{college.name}</bdi>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function InstitutionPage({ kind }: { kind: 'universities' | 'colleges' }) {
  const { t } = useTranslation();
  const { slug = '' } = useParams();
  const query = useInstitution(kind, slug);
  const place = query.data;
  usePageTitle(place?.name);

  if (query.isPending) return <PageLoading />;
  if (!place) {
    return (
      <EmptyState
        page
        title={t(query.isError ? 'catalogue.failedTitle' : 'pages.notFound.title')}
        text={t(query.isError ? 'errors.generic' : 'pages.notFound.text')}
        action={
          <Button asChild>
            <Link to="/explore">{t('home.browseAll')}</Link>
          </Button>
        }
      />
    );
  }
  const filter = kind === 'universities' ? 'university' : 'college';
  return (
    <>
      <PageHeader
        title={<bdi className="font-sans">{place.name}</bdi>}
        text={
          <>
            {t(kind === 'universities' ? 'place.university' : 'place.college')}
            {place.region ? (
              <>
                {', '}
                <bdi>{place.region}</bdi>
              </>
            ) : null}
          </>
        }
        crumbs={{
          label: t('nav.crumbs'),
          items: [{ to: '/explore', label: t('nav.explore') }, { label: <bdi>{place.name}</bdi> }],
        }}
      />
      {kind === 'universities' ? <LinkedColleges universityId={place.id} /> : null}
      <section className="mt-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl font-extrabold">{t('catalogue.material')}</h2>
          <Button asChild variant="outline" size="sm">
            <Link to={`/explore?${filter}=${place.slug}`}>{t('catalogue.searchHere')}</Link>
          </Button>
        </div>
        <MaterialList
          filters={{ ...noFilters, [filter]: place.slug }}
          empty={
            <EmptyState title={t('pages.exploreEmpty.title')} text={t('catalogue.nothingHere')} />
          }
        />
      </section>
    </>
  );
}
