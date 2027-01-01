import { useDeferredValue } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams, useSearchParams } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Notice } from '@/components/common/Notice';
import { PageLoading } from '@/components/common/PageLoading';
import { controlClass, Field, TextField } from '@/components/forms/Field';
import { Button } from '@/components/ui/button';
import { useAccount } from '@/features/auth/context';
import { useFormat } from '@/features/files/format';
import {
  peopleFilters,
  useAdminAction,
  usePeople,
  usePerson,
  type PeopleFilter,
  type Person,
} from './api';
import { AdminHeading, Failure, QueryList, ReasonAction, Tag } from './shared';

function PersonTags({ person }: { person: Person }) {
  const { t } = useTranslation();
  return (
    <span className="flex flex-wrap gap-1.5">
      {person.account_type ? (
        <Tag tone="plain">{t(`admin.types.${person.account_type}`)}</Tag>
      ) : (
        <Tag tone="plain">{t('admin.notSetUp')}</Tag>
      )}
      {person.account_status === 'active' ? null : (
        <Tag tone="bad">{t(`admin.accountStatus.${person.account_status}`)}</Tag>
      )}
      {person.activation_status === 'pending_activation' ? (
        <Tag tone="wait">{t('admin.waiting')}</Tag>
      ) : null}
      {person.can_upload ? <Tag tone="good">{t('admin.canUpload')}</Tag> : null}
      {person.is_verified ? <Tag tone="good">{t('admin.verified')}</Tag> : null}
    </span>
  );
}

export function PeoplePage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const search = params.get('q') ?? '';
  const wanted = params.get('filter') as PeopleFilter;
  const filter = peopleFilters.includes(wanted) ? wanted : 'all';
  const people = usePeople(useDeferredValue(search.trim()), filter);
  const update = (name: string, value: string) =>
    setParams(
      (current) => {
        if (value) current.set(name, value);
        else current.delete(name);
        return current;
      },
      { replace: true, preventScrollReset: true },
    );
  return (
    <>
      <AdminHeading title={t('admin.people')} />
      <div className="mb-5 grid gap-4 sm:grid-cols-[minmax(0,1fr)_16rem]">
        <TextField
          type="search"
          dir="auto"
          label={t('admin.findPerson')}
          hint={t('admin.findPersonHint')}
          value={search}
          onChange={(event) => update('q', event.target.value)}
        />
        <Field label={t('admin.show')}>
          {(props) => (
            <select
              {...props}
              className={controlClass}
              value={filter}
              onChange={(event) => update('filter', event.target.value)}
            >
              {peopleFilters.map((item) => (
                <option key={item} value={item}>
                  {t(`admin.filters.${item}`)}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <QueryList
        query={people}
        emptyTitle={t('catalogue.noMatchTitle')}
        emptyText={t('admin.noPeople')}
      >
        {(items) => (
          <ul className="divide-y surface">
            {items.map((person) => (
              <li key={person.id}>
                <Link
                  to={`/admin/people/${person.id}`}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3 hover:bg-accent"
                >
                  <span className="min-w-0">
                    <bdi className="block font-medium break-words">{person.display_name}</bdi>
                    <bdi className="text-sm text-muted-foreground">{person.email}</bdi>
                  </span>
                  <PersonTags person={person} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </QueryList>
    </>
  );
}

export function PersonPage() {
  const { t } = useTranslation();
  const format = useFormat();
  const { id = '' } = useParams();
  const self = useAccount().id === id;
  const { data: person, isPending, isError } = usePerson(id);
  const { pending, failure, run } = useAdminAction();
  if (isPending) return <PageLoading />;
  if (isError || !person) {
    return (
      <EmptyState
        page
        title={t('admin.noPersonTitle')}
        text={t('admin.noPersonText')}
        action={
          <Button asChild>
            <Link to="/admin/people">{t('admin.people')}</Link>
          </Button>
        }
      />
    );
  }
  const change = (name: string) => (note: string) =>
    run('admin_change_user', { p_user: id, p_change: name, p_reason: note || null });
  const action = (name: keyof typeof explain, required: boolean) => (
    <ReasonAction
      key={name}
      label={t(`admin.changes.${name}`)}
      explain={explain[name]}
      required={required}
      disabled={pending}
      onConfirm={change(name)}
    />
  );
  const explain = {
    activate: t('admin.explain.activate'),
    deactivate: t('admin.explain.deactivate'),
    grant_upload: t('admin.explain.grant_upload'),
    revoke_upload: t('admin.explain.revoke_upload'),
    verify: t('admin.explain.verify'),
    unverify: t('admin.explain.unverify'),
    suspend: t('admin.explain.suspend'),
    unsuspend: t('admin.explain.unsuspend'),
  };
  const suspended = person.account_status === 'suspended';
  const { activation_status: activation, account_type: type } = person;
  return (
    <div className="space-y-6">
      <div>
        <AdminHeading title={person.display_name} />
        <PersonTags person={person} />
        {type === 'institution' ? (
          <p className="mt-3">
            <Link
              to="/admin/institutions"
              className="underline underline-offset-4 hover:text-primary"
            >
              {t('admin.institution.open')}
            </Link>
          </p>
        ) : null}
      </div>
      <dl className="divide-y surface px-5">
        {(
          [
            [t('auth.email'), person.email],
            [t('admin.joined'), format.date(person.created_at)],
            [t('profile.bio'), person.bio],
            [t('onboarding.teacherBio'), person.professional_bio],
            [t('admin.places'), person.places.join('\n')],
            [
              t('onboarding.semester'),
              person.semester ? t('onboarding.semesterNumber', { number: person.semester }) : null,
            ],
            [t('admin.uploads'), format.number(person.uploads)],
            [t('admin.suspendedFor'), person.status_reason],
          ] as const
        )
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label} className="grid gap-x-3 py-3 sm:grid-cols-[11rem_minmax(0,1fr)]">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="break-words whitespace-pre-line">
                <bdi>{value}</bdi>
              </dd>
            </div>
          ))}
      </dl>
      {self ? (
        <Notice tone="warning">{t('errors.notYourself')}</Notice>
      ) : (
        <div className="flex flex-wrap gap-2">
          {suspended ? (
            action('unsuspend', false)
          ) : (
            <>
              {type === 'teacher'
                ? activation === 'active'
                  ? action('deactivate', true)
                  : action('activate', false)
                : null}
              {type === 'student'
                ? person.can_upload
                  ? action('revoke_upload', true)
                  : action('grant_upload', false)
                : null}
              {type === 'admin' || type === 'institution'
                ? null
                : person.is_verified
                  ? action('unverify', true)
                  : person.can_upload
                    ? action('verify', false)
                    : null}
              {action('suspend', true)}
            </>
          )}
        </div>
      )}
      <Failure failure={failure} />
      {person.history.length > 0 ? (
        <section>
          <h2 className="mb-3 text-2xl font-extrabold">{t('admin.history')}</h2>
          <ul className="divide-y surface px-5">
            {person.history.map((item) => (
              <li key={item.at} className="py-3">
                {t(`admin.accountStatus.${item.status}`)}, {format.dateTime(item.at)}
                {item.reason ? (
                  <bdi className="block text-sm text-muted-foreground">{item.reason}</bdi>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
