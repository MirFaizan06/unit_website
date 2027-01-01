import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Notice } from '@/components/common/Notice';
import { PageLoading } from '@/components/common/PageLoading';
import { ViewTabs } from '@/components/common/ViewTabs';
import { Field, TextField } from '@/components/forms/Field';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import { Select } from '@/components/ui/select';
import { useFormat } from '@/features/files/format';
import { matchesSearch } from '@/features/taxonomy/search';
import {
  institutionStatuses,
  useAdminAction,
  useHomeList,
  useList,
  useRegistrations,
  type HomeEntry,
  type InstitutionStatus,
  type Registration,
} from './api';
import { AdminHeading, Failure, QueryList, ReasonAction, Tag } from './shared';

const SHOWN = 40;
const tones = { pending: 'wait', verified: 'good', rejected: 'bad', revoked: 'bad' } as const;

/** For a name that was typed: which entry of the list it is, or a new one. */
function Match({
  kind,
  name,
  value,
  onChange,
}: {
  kind: 'university' | 'college';
  name: string;
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  const { t } = useTranslation();
  const list = useList(kind);
  return (
    <Field label={t('admin.institution.match', { name })}>
      {(props) => (
        <Combobox
          {...props}
          groups={[{ options: (list.data ?? []).filter((entry) => entry.status === 'active') }]}
          value={value}
          placeholder={t('admin.institution.addNew')}
          searchPlaceholder={t('common.search')}
          onSelect={onChange}
          onClear={() => onChange(null)}
          clearLabel={t('admin.institution.addNew')}
        />
      )}
    </Field>
  );
}

function RegistrationItem({ item }: { item: Registration }) {
  const { t } = useTranslation();
  const format = useFormat();
  const { pending, failure, run } = useAdminAction();
  const [university, setUniversity] = useState<string | null>(null);
  const [college, setCollege] = useState<string | null>(null);
  const waiting = item.status === 'pending';
  const decide = (decision: string) => (note: string) =>
    run('admin_review_institution', {
      p_user: item.id,
      p_decision: decision,
      p_note: note || null,
      p_university: university,
      p_college: college,
    });
  return (
    <li className="surface p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-sans text-lg font-bold break-words">
          <Link to={`/admin/people/${item.id}`} className="underline-offset-4 hover:underline">
            <bdi>{item.name}</bdi>
          </Link>
        </h2>
        <Tag tone={tones[item.status]}>{t(`admin.institution.status.${item.status}`)}</Tag>
        {item.account_status === 'active' ? null : (
          <Tag tone="bad">{t(`admin.accountStatus.${item.account_status}`)}</Tag>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        {t(`institutions.kinds.${item.kind}`)}
        {item.kind === 'college' ? (
          <>
            {' · '}
            <bdi>{item.university_name}</bdi>
          </>
        ) : null}
        {' · '}
        {format.date(item.updated_at)}
      </p>
      <dl className="mt-3 divide-y border-y">
        {(
          [
            [t('admin.institution.contact'), `${item.contact_name}, ${item.contact_role}`],
            [t('auth.email'), item.email],
            // Shown as text on purpose: it was typed by a stranger and may point anywhere.
            [t('institutions.website'), item.website],
            [t('institutions.message'), item.message],
            [t('files.reason'), item.review_note],
            [t('admin.uploads'), item.uploads > 0 ? format.number(item.uploads) : null],
          ] as const
        )
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label} className="grid gap-x-3 py-2 sm:grid-cols-[11rem_minmax(0,1fr)]">
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="break-words whitespace-pre-line">
                <bdi>{value}</bdi>
              </dd>
            </div>
          ))}
      </dl>
      {waiting && (item.university_other || item.college_other) ? (
        <div className="mt-4 space-y-4">
          {item.university_other ? (
            <Match
              kind="university"
              name={item.university_other}
              value={university}
              onChange={setUniversity}
            />
          ) : null}
          {item.college_other ? (
            <Match kind="college" name={item.college_other} value={college} onChange={setCollege} />
          ) : null}
        </div>
      ) : null}
      {waiting || item.status === 'verified' ? (
        <div className="mt-4 flex flex-wrap gap-2">
          {(waiting ? (['verify', 'reject'] as const) : (['revoke'] as const)).map((decision) => (
            <ReasonAction
              key={decision}
              label={t(`admin.institution.${decision}`)}
              explain={t(`admin.institution.explain.${decision}`)}
              required={decision !== 'verify'}
              disabled={pending}
              onConfirm={decide(decision)}
            />
          ))}
        </div>
      ) : null}
      <Failure failure={failure} />
    </li>
  );
}

function Registrations() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<InstitutionStatus>('pending');
  return (
    <>
      <div className="mb-5 max-w-xs">
        <Field label={t('admin.show')}>
          {(props) => (
            <Select
              {...props}
              groups={[
                {
                  options: institutionStatuses.map((item) => ({
                    id: item,
                    name: t(`admin.institution.status.${item}`),
                  })),
                },
              ]}
              value={status}
              onSelect={(id) => setStatus(id as InstitutionStatus)}
            />
          )}
        </Field>
      </div>
      {status === 'pending' ? (
        <Notice tone="warning" className="mb-5">
          {t('admin.institution.howTo')}
        </Notice>
      ) : null}
      <QueryList
        query={useRegistrations(status)}
        emptyTitle={t('admin.emptyTitle')}
        emptyText={t('admin.institution.empty')}
      >
        {(items) => (
          <ul className="space-y-4">
            {items.map((item) => (
              <RegistrationItem key={item.id} item={item} />
            ))}
          </ul>
        )}
      </QueryList>
    </>
  );
}

function HomeList() {
  const { t } = useTranslation();
  const format = useFormat();
  const query = useHomeList();
  const { pending, failure, run } = useAdminAction();
  const [kind, setKind] = useState<HomeEntry['kind']>('university');
  const [search, setSearch] = useState('');
  if (query.isError) {
    return (
      <EmptyState
        failed
        title={t('catalogue.failedTitle')}
        text={t('errors.generic')}
        action={<Button onClick={() => void query.refetch()}>{t('common.tryAgain')}</Button>}
      />
    );
  }
  if (!query.data) return <PageLoading />;
  const entries = query.data.entries.filter((entry) => entry.kind === kind);
  const matches = entries.filter((entry) => matchesSearch(entry.name, search));
  const set = (ids: string[], shown: boolean) =>
    void run('admin_set_on_home', { p_kind: kind, p_ids: ids, p_shown: shown });
  return (
    <div className="space-y-5">
      <p className="text-muted-foreground">{t('admin.institution.homeText')}</p>
      <label className="surface flex min-h-13 items-center gap-3 px-5 py-3 font-semibold">
        <input
          type="checkbox"
          className="size-5 shrink-0 accent-primary"
          checked={query.data.shown}
          disabled={pending}
          onChange={(event) => void run('admin_show_home_list', { p_shown: event.target.checked })}
        />
        {t('admin.institution.showSection')}
      </label>
      <div className="grid gap-4 sm:grid-cols-[14rem_minmax(0,1fr)]">
        <Field label={t('admin.list')}>
          {(props) => (
            <Select
              {...props}
              groups={[
                {
                  options: (['university', 'college'] as const).map((item) => ({
                    id: item,
                    name: t(`admin.kinds.${item}`),
                  })),
                },
              ]}
              value={kind}
              onSelect={(id) => setKind(id as HomeEntry['kind'])}
            />
          )}
        </Field>
        <TextField
          type="search"
          dir="auto"
          label={t('common.search')}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <p role="status" className="me-auto text-sm text-muted-foreground">
          {t('admin.institution.shownCount', {
            shown: format.number(
              entries.filter((entry) => entry.on_home && entry.materials > 0).length,
            ),
            number: format.number(entries.length),
          })}
        </p>
        {([true, false] as const).map((shown) => (
          <Button
            key={String(shown)}
            variant="outline"
            size="sm"
            disabled={pending || !matches.some((entry) => entry.on_home !== shown)}
            onClick={() =>
              set(
                matches.filter((entry) => entry.on_home !== shown).map((entry) => entry.id),
                shown,
              )
            }
          >
            {t(shown ? 'admin.institution.showThese' : 'admin.institution.hideThese')}
          </Button>
        ))}
      </div>
      <Failure failure={failure} />
      {matches.length === 0 ? (
        <EmptyState title={t('catalogue.noMatchTitle')} text={t('admin.noEntries')} />
      ) : (
        <ul className="divide-y surface px-5">
          {matches.slice(0, SHOWN).map((entry) => (
            <li key={entry.id}>
              <label className="flex min-h-12 items-center gap-3 py-2">
                <input
                  type="checkbox"
                  className="size-5 shrink-0 accent-primary"
                  checked={entry.on_home}
                  disabled={pending}
                  onChange={(event) => set([entry.id], event.target.checked)}
                />
                <span className="min-w-0 flex-1 justify-between gap-3 break-words sm:flex">
                  <bdi>{entry.name}</bdi>
                  <span className="block shrink-0 text-sm text-muted-foreground">
                    {entry.materials > 0
                      ? t('admin.institution.published', { number: format.number(entry.materials) })
                      : t('admin.institution.noMaterial')}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {matches.length > SHOWN ? (
        <p className="text-sm text-muted-foreground">
          {t('admin.moreEntries', { shown: SHOWN, number: matches.length })}
        </p>
      ) : null}
    </div>
  );
}

export function InstitutionsPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const home = params.get('view') === 'home';
  return (
    <>
      <AdminHeading title={t('admin.institutions')} text={t('admin.institution.text')} />
      <ViewTabs
        label={t('admin.institutions')}
        current={home ? 'home' : 'registrations'}
        views={[
          { value: 'registrations', label: t('admin.institution.registrations') },
          { value: 'home', label: t('admin.institution.homeList') },
        ]}
      />
      {home ? <HomeList /> : <Registrations />}
    </>
  );
}
