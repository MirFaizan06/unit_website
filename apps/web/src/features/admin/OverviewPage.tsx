import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Notice } from '@/components/common/Notice';
import { PageLoading } from '@/components/common/PageLoading';
import { useFormat } from '@/features/files/format';
import { useAudit, useOverview } from './api';
import { AuditList } from './AuditPage';
import { CleanUp } from './CleanUp';
import { AdminHeading } from './shared';

const waiting = [
  { key: 'pending_review', to: '/admin/review' },
  { key: 'reports', to: '/admin/reports' },
  { key: 'teachers_waiting', to: '/admin/people?filter=teachers_waiting' },
  { key: 'applications', to: '/admin/applications' },
  { key: 'institutions_waiting', to: '/admin/institutions' },
] as const;

export function OverviewPage() {
  const { t } = useTranslation();
  const format = useFormat();
  const { data, isError } = useOverview();
  const audit = useAudit(null);
  return (
    <>
      <AdminHeading title={t('admin.overview')} />
      {isError ? <Notice tone="error">{t('errors.generic')}</Notice> : null}
      {data ? (
        <>
          <ul className="grid gap-4 sm:grid-cols-2">
            {waiting.map(({ key, to }) => (
              <li key={key}>
                <Link
                  to={to}
                  className="surface lift flex min-h-20 items-center justify-between gap-4 px-5 py-3 font-semibold"
                >
                  {t(`admin.counts.${key}`)}
                  <span
                    className={
                      data[key] > 0
                        ? 'text-3xl font-extrabold text-primary'
                        : 'text-3xl font-extrabold text-muted-foreground'
                    }
                  >
                    {format.number(data[key])}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-muted-foreground">
            {t('admin.totals', {
              published: format.number(data.published),
              contributors: format.number(data.contributors),
              size: format.size(data.storage_bytes),
            })}
          </p>
        </>
      ) : isError ? null : (
        <PageLoading />
      )}
      {audit.data && audit.data.length > 0 ? (
        <section className="mt-10">
          <h2 className="mb-4 text-2xl font-extrabold">{t('admin.recent')}</h2>
          <AuditList entries={audit.data.slice(0, 5)} />
        </section>
      ) : null}
      <CleanUp />
    </>
  );
}
