import { Upload } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Notice } from '@/components/common/Notice';
import { PageHeader } from '@/components/common/PageHeader';
import { PageLoading } from '@/components/common/PageLoading';
import { Button } from '@/components/ui/button';
import { useAccount } from '@/features/auth/context';
import { ContributorApplication } from '@/features/community/ContributorApplication';
import { InstitutionStatus } from '@/features/institutions/InstitutionStatus';
import { usePageTitle } from '@/hooks/usePageTitle';
import { cn } from '@/lib/utils';
import { useSubmissions, useUploadOptions } from './api';
import { useFormat } from './format';
import { UploadForm } from './UploadForm';

const tones = {
  draft: 'bg-secondary text-muted-foreground',
  pending_review: 'bg-warning-soft text-warning',
  published: 'bg-success-soft text-success',
  rejected: 'bg-destructive/5 text-destructive',
  hidden: 'bg-secondary text-muted-foreground',
  removed: 'bg-secondary text-muted-foreground',
};

function Submissions() {
  const { t } = useTranslation();
  const format = useFormat();
  const { data, isError } = useSubmissions();
  if (isError) return <Notice tone="error">{t('errors.generic')}</Notice>;
  if (!data) return <PageLoading />;
  if (data.length === 0) return <p className="text-muted-foreground">{t('files.noneYet')}</p>;
  return (
    <ul className="divide-y surface px-4 sm:px-5">
      {data.map((item) => (
        <li key={item.id} className="py-4">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <div className="min-w-0">
              <p className="font-medium break-words">
                {item.status === 'published' ? (
                  <Link
                    to={`/materials/${item.slug}`}
                    className="underline-offset-4 hover:underline"
                  >
                    <bdi>{item.title}</bdi>
                  </Link>
                ) : (
                  <bdi>{item.title}</bdi>
                )}
              </p>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {t(`types.${item.material_type}`)}, {format.date(item.created_at)}
              </p>
            </div>
            <span
              className={cn('rounded-full px-3 py-0.5 text-sm font-semibold', tones[item.status])}
            >
              {t(`files.status.${item.status}`)}
            </span>
          </div>
          {item.review_reason ? (
            <p className="mt-2 text-sm">
              {t(`files.reasons.${item.review_reason}`)}
              {item.review_note ? (
                <bdi className="mt-1 block text-muted-foreground">{item.review_note}</bdi>
              ) : null}
            </p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function UploadPage() {
  const { t } = useTranslation();
  const account = useAccount();
  const options = useUploadOptions();
  usePageTitle(t('files.uploadTitle'));

  if (!account.can_upload && account.account_type === 'student') {
    return (
      <div className="max-w-2xl space-y-6">
        <PageHeader title={t('contribute.title')} text={t('contribute.intro')} />
        <ContributorApplication />
      </div>
    );
  }
  if (!account.can_upload && account.institution) {
    return <InstitutionStatus institution={account.institution} />;
  }
  if (!account.can_upload) {
    return (
      <EmptyState
        icon={Upload}
        page
        title={t('files.noAccessTitle')}
        text={t('profile.teacherPending')}
        action={
          <Button asChild>
            <Link to="/explore">{t('home.browseAll')}</Link>
          </Button>
        }
      />
    );
  }
  return (
    <div className="max-w-2xl space-y-10">
      <div>
        <PageHeader title={t('files.uploadTitle')} text={t('files.uploadIntro')} />
        <div className="surface p-5 sm:p-6">
          {options.isError ? (
            <Notice tone="error">{t('errors.generic')}</Notice>
          ) : options.data ? (
            <UploadForm
              types={options.data.types}
              maxBytes={options.data.max_bytes}
              institution={account.institution}
            />
          ) : (
            <PageLoading />
          )}
        </div>
      </div>
      <section>
        <h2 className="mb-4 text-2xl font-extrabold">{t('files.mine')}</h2>
        <Submissions />
      </section>
    </div>
  );
}
