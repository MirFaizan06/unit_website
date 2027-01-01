import { Award, Download, FileText, GraduationCap, Landmark, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Avatar } from '@/components/common/Avatar';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/common/PageHeader';
import { PageLoading } from '@/components/common/PageLoading';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/context';
import { useFormat } from '@/features/files/format';
import { PersonName } from '@/features/people/PersonName';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useContributors, type Contributor } from './api';

function Card({ person }: { person: Contributor }) {
  const { t } = useTranslation();
  const format = useFormat();
  const name = <PersonName name={person.name} verified={person.is_verified} />;
  return (
    <li className="surface lift relative flex flex-col gap-4 p-5">
      <div className="flex items-center gap-4">
        <Avatar name={person.name} size="lg" />
        <div className="min-w-0">
          <h3 className="font-sans text-lg leading-snug font-extrabold">
            {person.id ? (
              <Link to={`/people/${person.id}`} className="after:absolute after:inset-0">
                {name}
              </Link>
            ) : (
              name
            )}
          </h3>
          <p className="text-sm text-muted-foreground">{t(`admin.types.${person.account_type}`)}</p>
        </div>
      </div>
      <ul aria-label={t('contributors.subjects')} className="flex flex-wrap gap-1.5">
        {person.subjects.map((subject) => (
          <li
            key={subject}
            className="rounded-full bg-secondary px-3 py-0.5 text-sm font-medium break-words"
          >
            <bdi>{subject}</bdi>
          </li>
        ))}
      </ul>
      <p className="mt-auto flex flex-wrap gap-x-5 gap-y-1 border-t pt-3 text-sm text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <FileText aria-hidden className="size-4 text-primary" />
          {t('contributors.shared', { number: format.number(person.published) })}
        </span>
        <span className="flex items-center gap-1.5">
          <Download aria-hidden className="size-4 text-primary" />
          {t('contributors.downloaded', { number: format.number(person.downloads) })}
        </span>
      </p>
    </li>
  );
}

export function ContributorsPage() {
  const { t } = useTranslation();
  const format = useFormat();
  const auth = useAuth();
  const viewer = auth.status === 'signedIn' ? auth.account.id : null;
  const query = useContributors(viewer, auth.status !== 'loading');
  usePageTitle(t('contributors.title'));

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
  const { total, published, downloads, people } = query.data;
  const groups = (
    [
      ['institution', Landmark],
      ['teacher', GraduationCap],
      ['student', Award],
    ] as const
  ).map(([type, icon]) => ({
    type,
    icon,
    people: people.filter((person) => person.account_type === type),
  }));
  const totals = [
    { key: 'people', number: total, icon: Users },
    { key: 'papers', number: published, icon: FileText },
    { key: 'downloads', number: downloads, icon: Download },
  ] as const;

  return (
    <>
      <PageHeader title={t('contributors.title')} text={t('contributors.intro')}>
        {total > 0 ? (
          <dl className="grid grid-cols-3 gap-2 sm:max-w-xl sm:gap-3">
            {totals.map(({ key, number, icon: Icon }) => (
              <div
                key={key}
                className="flex flex-col-reverse justify-end rounded-2xl bg-primary-soft p-3 sm:p-4"
              >
                <dt className="text-xs text-muted-foreground sm:text-sm">
                  {t(`contributors.totals.${key}`)}
                </dt>
                <dd className="font-sans text-xl font-extrabold sm:text-3xl">
                  <Icon aria-hidden className="mb-1 size-5 text-primary" />
                  {format.number(number)}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
      </PageHeader>
      {total === 0 ? (
        <EmptyState title={t('contributors.emptyTitle')} text={t('contributors.emptyText')} />
      ) : (
        groups.map(({ type, icon: Icon, people: members }) =>
          members.length > 0 ? (
            <section key={type} className="mb-10">
              <h2 className="title-section flex items-center gap-2.5">
                <Icon aria-hidden className="size-6 shrink-0 text-primary" />
                {t(`contributors.groups.${type}.title`)}
              </h2>
              <p className="mt-1 mb-5 max-w-prose text-muted-foreground">
                {t(`contributors.groups.${type}.text`)}
              </p>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {members.map((person, index) => (
                  <Card key={person.id ?? `${person.name}-${index}`} person={person} />
                ))}
              </ul>
            </section>
          ) : null,
        )
      )}
      <section className="rounded-3xl bg-brand p-6 sm:p-10">
        <h2 className="title-section">{t('contributors.joinTitle')}</h2>
        <p className="mt-2 max-w-prose font-semibold">{t('contributors.joinText')}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button asChild size="lg" variant="dark">
            <Link to={viewer ? '/upload' : '/sign-up'}>
              {t(viewer ? 'contributors.join' : 'home.join')}
            </Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link to="/guidelines">{t('legal.guidelines')}</Link>
          </Button>
        </div>
      </section>
    </>
  );
}
