import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Notice } from '@/components/common/Notice';
import { PageHeader } from '@/components/common/PageHeader';
import { PageLoading } from '@/components/common/PageLoading';
import { Button } from '@/components/ui/button';
import { ReportForm } from '@/features/community/ReportForm';
import { SaveButton } from '@/features/feed/SaveButton';
import { DownloadButton } from '@/features/files/DownloadButton';
import { useFormat } from '@/features/files/format';
import { ReactionBar } from '@/features/reactions/ReactionBar';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useMaterial } from './api';
import { MaterialCover } from './MaterialCover';
import { isPractice } from './TypeBadge';

const linkClass = 'underline underline-offset-4 hover:text-primary';

export function MaterialPage() {
  const { t } = useTranslation();
  const { slug = '' } = useParams();
  const format = useFormat();
  const query = useMaterial(slug);
  const material = query.data;
  usePageTitle(material?.title);

  if (query.isPending) return <PageLoading />;
  if (query.isError) {
    return (
      <EmptyState
        failed
        page
        title={t('catalogue.failedTitle')}
        text={t('errors.generic')}
        action={<Button onClick={() => void query.refetch()}>{t('common.tryAgain')}</Button>}
      />
    );
  }
  if (!material) {
    return (
      <EmptyState
        page
        title={t('catalogue.goneTitle')}
        text={t('catalogue.goneText')}
        action={
          <Button asChild>
            <Link to="/explore">{t('home.browseAll')}</Link>
          </Button>
        }
      />
    );
  }

  const size = format.size(material.file_size_bytes);
  const rows: [string, ReactNode][] = [
    [
      t('place.university'),
      <Link key="u" className={linkClass} to={`/universities/${material.university_slug}`}>
        <bdi>{material.university_name}</bdi>
      </Link>,
    ],
    [
      t('place.college'),
      material.college_slug ? (
        <Link key="c" className={linkClass} to={`/colleges/${material.college_slug}`}>
          <bdi>{material.college_name}</bdi>
        </Link>
      ) : (
        t('catalogue.wholeUniversity')
      ),
    ],
    [
      t('catalogue.subject'),
      <Link key="s" className={linkClass} to={`/explore?subject=${material.subject_slug}`}>
        <bdi>{material.subject_name}</bdi>
      </Link>,
    ],
    [t('onboarding.semester'), t('onboarding.semesterNumber', { number: material.semester })],
    [t('catalogue.year'), [material.exam_session, material.exam_year].filter(Boolean).join(' ')],
    [t('catalogue.paperCode'), material.paper_code ? <bdi>{material.paper_code}</bdi> : null],
    [
      t('catalogue.sharedBy'),
      material.uploader_id ? (
        <Link key="b" className={linkClass} to={`/people/${material.uploader_id}`}>
          <bdi>{material.uploader_display}</bdi>
        </Link>
      ) : (
        <bdi key="b">{material.uploader_display}</bdi>
      ),
    ],
    [t('catalogue.published'), format.date(material.published_at)],
    [
      t('catalogue.file'),
      material.page_count
        ? t('catalogue.pagesAndSize', { number: material.page_count, size })
        : size,
    ],
    [t('catalogue.downloads'), format.number(material.download_count)],
  ];
  const when = [material.exam_session, material.exam_year].filter(Boolean).join(' ');
  return (
    // The key keeps a download or report of one material from carrying over to the next.
    <article key={material.id}>
      <PageHeader
        title={<bdi className="font-sans">{material.title}</bdi>}
        text={
          <>
            <bdi>{material.subject_name}</bdi>
            {' · '}
            {t('onboarding.semesterNumber', { number: material.semester })}
            {when ? (
              <>
                {' · '}
                <bdi>{when}</bdi>
              </>
            ) : null}
          </>
        }
        crumbs={{
          label: t('nav.crumbs'),
          items: [
            { to: '/explore', label: t('nav.explore') },
            {
              to: `/universities/${material.university_slug}`,
              label: <bdi>{material.university_name}</bdi>,
            },
            { label: t(`types.${material.material_type}`) },
          ],
        }}
      />
      <div className="grid items-start gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <MaterialCover material={material} />
          <div className="mt-6 flex flex-wrap items-start gap-3">
            <DownloadButton materialId={material.id} slug={material.slug} />
            <SaveButton materialId={material.id} />
            <ReactionBar materialId={material.id} slug={material.slug} title={material.title} />
          </div>
          {material.description ? (
            <p className="mt-6 max-w-prose break-words">
              <bdi>{material.description}</bdi>
            </p>
          ) : null}
          {isPractice(material.material_type) ? (
            <Notice tone="warning" className="mt-6">
              {t('catalogue.practiceNote')}
            </Notice>
          ) : (
            <p className="mt-4 max-w-prose text-sm text-muted-foreground">
              {t(
                material.provenance_status === 'source_checked'
                  ? 'catalogue.sourceChecked'
                  : 'catalogue.sourceUnchecked',
              )}
            </p>
          )}
        </div>
        <div className="min-w-0">
          <dl className="surface divide-y px-5">
            {rows
              .filter(([, value]) => Boolean(value))
              .map(([label, value]) => (
                <div key={label} className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-3 py-3">
                  <dt className="text-sm leading-6 text-muted-foreground">{label}</dt>
                  <dd className="font-semibold break-words">{value}</dd>
                </div>
              ))}
          </dl>
          <div className="mt-4">
            <ReportForm materialId={material.id} />
          </div>
        </div>
      </div>
    </article>
  );
}
