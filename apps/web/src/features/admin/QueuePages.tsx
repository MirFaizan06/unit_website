import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { TypeBadge } from '@/features/catalogue/TypeBadge';
import { useFormat } from '@/features/files/format';
import { useAdminAction, useApplications, useReports, type Application, type Report } from './api';
import { AdminHeading, Failure, QueryList, ReasonAction } from './shared';

const linkClass = 'underline underline-offset-4 hover:text-primary';

function ApplicationItem({ item }: { item: Application }) {
  const { t } = useTranslation();
  const format = useFormat();
  const { pending, failure, run } = useAdminAction();
  const decide = (approve: boolean) => (note: string) =>
    run('admin_review_application', {
      p_application: item.id,
      p_approve: approve,
      p_note: note || null,
    });
  return (
    <li className="surface p-5">
      <h2 className="font-sans text-lg font-bold">
        <Link
          to={`/admin/people/${item.student_id}`}
          className="underline-offset-4 hover:underline"
        >
          <bdi>{item.display_name}</bdi>
        </Link>
      </h2>
      <p className="text-sm text-muted-foreground">
        <bdi>{item.subjects.join(', ')}</bdi>, {format.date(item.created_at)}
      </p>
      <p dir="auto" className="mt-3 break-words whitespace-pre-line">
        {item.reason}
      </p>
      {item.sample_reference ? (
        // Shown as text on purpose: it was typed by a stranger and may point anywhere.
        <p className="mt-2 text-sm break-words">
          {t('contribute.sample')}: <bdi>{item.sample_reference}</bdi>
        </p>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        <ReasonAction
          label={t('admin.approve')}
          explain={t('admin.explain.grant_upload')}
          disabled={pending}
          onConfirm={decide(true)}
        />
        <ReasonAction
          label={t('files.reject')}
          explain={t('admin.explain.rejectApplication')}
          required
          disabled={pending}
          onConfirm={decide(false)}
        />
      </div>
      <Failure failure={failure} />
    </li>
  );
}

export function ApplicationsPage() {
  const { t } = useTranslation();
  return (
    <>
      <AdminHeading title={t('admin.applications')} text={t('admin.applicationsText')} />
      <QueryList
        query={useApplications()}
        emptyTitle={t('files.queueEmptyTitle')}
        emptyText={t('admin.applicationsEmpty')}
      >
        {(items) => (
          <ul className="space-y-4">
            {items.map((item) => (
              <ApplicationItem key={item.id} item={item} />
            ))}
          </ul>
        )}
      </QueryList>
    </>
  );
}

function ReportItem({ item }: { item: Report }) {
  const { t } = useTranslation();
  const format = useFormat();
  const { pending, failure, run } = useAdminAction();
  const resolve = (hide: boolean) => (note: string) =>
    run('admin_resolve_report', { p_report: item.id, p_hide: hide, p_note: note || null });
  return (
    <li className="surface p-5">
      <p className="font-medium">{t(`report.reasons.${item.reason_code}`)}</p>
      {item.details ? (
        <p dir="auto" className="mt-1 break-words whitespace-pre-line">
          {item.details}
        </p>
      ) : null}
      <div className="mt-3 border-s-2 ps-3">
        <TypeBadge type={item.material_type} />
        <Link to={`/materials/${item.slug}`} className={linkClass}>
          <bdi>{item.title}</bdi>
        </Link>
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        <bdi>{item.reporter}</bdi>, {format.date(item.created_at)}
        {item.open_reports > 1
          ? `. ${t('admin.openReports', { number: format.number(item.open_reports) })}`
          : null}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <ReasonAction
          label={t('admin.hideMaterial')}
          explain={t('admin.explain.hideReported')}
          disabled={pending}
          onConfirm={resolve(true)}
        />
        <ReasonAction
          label={t('admin.dismiss')}
          explain={t('admin.explain.dismiss')}
          disabled={pending}
          onConfirm={resolve(false)}
        />
      </div>
      <Failure failure={failure} />
    </li>
  );
}

export function ReportsPage() {
  const { t } = useTranslation();
  return (
    <>
      <AdminHeading title={t('admin.reports')} text={t('admin.reportsText')} />
      <QueryList
        query={useReports()}
        emptyTitle={t('files.queueEmptyTitle')}
        emptyText={t('admin.reportsEmpty')}
      >
        {(items) => (
          <ul className="space-y-4">
            {items.map((item) => (
              <ReportItem key={item.id} item={item} />
            ))}
          </ul>
        )}
      </QueryList>
    </>
  );
}
