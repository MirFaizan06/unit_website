import { CircleHelp, GraduationCap, Quote as QuoteMark, School, Search } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { Avatar } from '@/components/common/Avatar';
import { Chip, ChipGroup } from '@/components/common/Chip';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadMore } from '@/components/common/LoadMore';
import { Notice } from '@/components/common/Notice';
import { PageHeader } from '@/components/common/PageHeader';
import { ViewTabs } from '@/components/common/ViewTabs';
import { Button } from '@/components/ui/button';
import { useAccount } from '@/features/auth/context';
import { materialTypes } from '@/features/catalogue/api';
import { typeLooks } from '@/features/catalogue/MaterialCover';
import { useRequests } from '@/features/requests/api';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useLocale } from '@/i18n';
import { useFeed, useFeedChange, useQuote, type FeedOptions } from './api';
import { FeedPost } from './FeedPost';

function Quote() {
  const [locale] = useLocale();
  const { data } = useQuote(locale);
  if (!data) return null;
  return (
    <figure className="surface flex gap-4 p-5">
      <QuoteMark aria-hidden className="size-8 shrink-0 fill-brand text-brand" />
      <div>
        <blockquote dir="auto" className="text-lg font-semibold">
          {data.text}
        </blockquote>
        {data.attribution ? (
          <figcaption dir="auto" className="mt-1 text-sm text-muted-foreground">
            {data.attribution}
          </figcaption>
        ) : null}
      </div>
    </figure>
  );
}

function PostSkeletons() {
  const { t } = useTranslation();
  return (
    <div role="status" className="space-y-5">
      <span className="sr-only">{t('common.loading')}</span>
      {[1, 2].map((key) => (
        <div key={key} aria-hidden className="surface animate-pulse overflow-hidden">
          <div className="flex items-center gap-3 p-5">
            <div className="size-11 rounded-full bg-muted" />
            <div className="space-y-2">
              <div className="h-3.5 w-36 rounded-full bg-muted" />
              <div className="h-3 w-24 rounded-full bg-muted" />
            </div>
          </div>
          <div className="mx-5 h-52 rounded-3xl bg-muted" />
          <div className="h-16" />
        </div>
      ))}
    </div>
  );
}

function Posts({ options, onClear }: { options: FeedOptions; onClear: () => void }) {
  const { t } = useTranslation();
  const feed = useFeed(options);
  const change = useFeedChange();
  const items = feed.data?.pages.flat() ?? [];
  const narrowed = Boolean(options.type ?? options.semester ?? options.college);

  if (feed.isPending) return <PostSkeletons />;
  if (items.length === 0 && feed.isError) {
    return (
      <EmptyState
        failed
        title={t('catalogue.failedTitle')}
        text={t('errors.generic')}
        action={<Button onClick={() => void feed.refetch()}>{t('common.tryAgain')}</Button>}
      />
    );
  }
  const empty = narrowed ? 'filteredEmpty' : options.latest ? 'exploreEmpty' : 'feedEmpty';
  return (
    <>
      {change.isError ? <Notice tone="error">{t('errors.generic')}</Notice> : null}
      {items.length === 0 ? (
        <EmptyState
          title={t(`pages.${empty}.title`)}
          text={t(`pages.${empty}.text`)}
          action={
            <>
              {narrowed ? (
                <Button onClick={onClear}>{t('feed.showAll')}</Button>
              ) : (
                <Button asChild>
                  <Link to="/explore">{t('home.browseAll')}</Link>
                </Button>
              )}
              <Button asChild variant="outline">
                <Link to="/requests">{t('requests.new')}</Link>
              </Button>
            </>
          }
        />
      ) : (
        <>
          <ul className="space-y-5">
            {items.map((item) => (
              <li key={item.id}>
                <FeedPost
                  item={item}
                  busy={change.isPending}
                  onDismiss={options.latest ? undefined : () => change.mutate(item.id)}
                />
              </li>
            ))}
          </ul>
          <LoadMore shown={items.length} query={feed} />
        </>
      )}
      {options.latest ? null : (
        <div className="mt-4 text-sm text-muted-foreground">
          <p>{t('feed.how')}</p>
          <Button
            variant="link"
            size="sm"
            className="px-0"
            disabled={change.isPending}
            onClick={() => change.mutate(null)}
          >
            {t('feed.reset')}
          </Button>
        </div>
      )}
    </>
  );
}

function SideCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="surface p-5">
      <h2 className="mb-3 text-lg font-extrabold">{title}</h2>
      {children}
    </section>
  );
}

function OpenRequests() {
  const { t } = useTranslation();
  const items = useRequests('open').data?.pages[0]?.slice(0, 4) ?? [];
  return (
    <SideCard title={t('feed.askedFor')}>
      {items.length > 0 ? (
        <ul className="mb-4 space-y-3">
          {items.map((item) => (
            <li key={item.id} className="flex gap-3 text-sm">
              <CircleHelp aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
              <span className="min-w-0">
                <bdi className="block truncate font-semibold">{item.title}</bdi>
                <span className="text-muted-foreground">
                  <bdi>{item.subject_name}</bdi>
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mb-4 text-sm text-muted-foreground">{t('pages.requestsEmpty.text')}</p>
      )}
      <Button asChild variant="outline" size="sm">
        <Link to="/requests">{t('requests.new')}</Link>
      </Button>
    </SideCard>
  );
}

export function FeedPage() {
  const { t } = useTranslation();
  const account = useAccount();
  const [params, setParams] = useSearchParams();
  // An institution has no course to match, so it only gets the newest material.
  const institution = account.institution !== null;
  const latest = institution || params.get('view') === 'latest';
  const type = materialTypes.find((item) => item === params.get('type')) ?? null;
  const { student } = account;
  const ownSemester = student !== null && params.get('semester') === 'mine';
  const ownCollege = Boolean(student?.college_id) && params.get('college') === 'mine';
  usePageTitle(t('nav.feed'));

  const set = (changes: Record<string, string | null>) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [name, value] of Object.entries(changes)) {
          if (value) next.set(name, value);
          else next.delete(name);
        }
        return next;
      },
      { preventScrollReset: true },
    );
  const showAll = () => set({ type: null, semester: null, college: null });
  const course = [student?.programme_name, student?.major_name].filter(Boolean).join(', ');
  const place = student?.college_name ?? student?.university_name;

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <div className="min-w-0 space-y-5">
        <PageHeader
          lead={<Avatar name={account.display_name} size="lg" />}
          title={t('feed.greeting', { name: account.display_name })}
          text={
            student ? (
              <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <span className="flex items-center gap-1.5">
                  <GraduationCap aria-hidden className="size-4 shrink-0" />
                  <span>
                    {course ? <bdi>{course}</bdi> : null}
                    {course ? <span aria-hidden> · </span> : null}
                    <span className="whitespace-nowrap">
                      {t('onboarding.semesterNumber', { number: student.semester })}
                    </span>
                  </span>
                </span>
                {place ? (
                  <span className="flex items-center gap-1.5">
                    <School aria-hidden className="size-4 shrink-0" />
                    <bdi>{place}</bdi>
                  </span>
                ) : null}
              </span>
            ) : null
          }
        >
          <Link
            to="/explore"
            className="flex h-13 items-center gap-3 rounded-xl border border-input px-4 text-muted-foreground hover:border-foreground hover:text-foreground"
          >
            <Search aria-hidden className="size-5 shrink-0" />
            <span className="truncate">{t('feed.search')}</span>
          </Link>
        </PageHeader>
        {student && !student.major_subject_id ? (
          <Notice tone="warning">
            {t('feed.noMajor')}{' '}
            <Link to="/profile" className="font-semibold underline underline-offset-4">
              {t('feed.setMajor')}
            </Link>
          </Notice>
        ) : null}
        {account.account_type === 'teacher' && !account.can_upload ? (
          <Notice tone="warning">{t('profile.teacherPending')}</Notice>
        ) : null}
        {institution && !account.can_upload ? (
          <Notice tone="warning">
            <Link to="/upload" className="font-semibold underline underline-offset-4">
              {t('institutions.pendingTitle')}
            </Link>
          </Notice>
        ) : null}
        <Quote />
        <div>
          {institution ? null : (
            <ViewTabs
              label={t('nav.feed')}
              current={latest ? 'latest' : 'forYou'}
              keep={['type', 'semester', 'college']}
              views={[
                { value: 'forYou', label: t('feed.forYou') },
                { value: 'latest', label: t('feed.latest') },
              ]}
            />
          )}
          <ChipGroup label={t('catalogue.filters')}>
            <Chip pressed={!type && !ownSemester && !ownCollege} onClick={showAll}>
              {t('feed.allTypes')}
            </Chip>
            {materialTypes.map((item) => {
              const Icon = typeLooks[item].icon;
              return (
                <Chip
                  key={item}
                  pressed={type === item}
                  onClick={() => set({ type: type === item ? null : item })}
                >
                  <Icon aria-hidden />
                  {t(`feed.types.${item}`)}
                </Chip>
              );
            })}
            {student ? (
              <Chip
                pressed={ownSemester}
                onClick={() => set({ semester: ownSemester ? null : 'mine' })}
              >
                {t('feed.reasons.semester')}
              </Chip>
            ) : null}
            {student?.college_id ? (
              <Chip
                pressed={ownCollege}
                onClick={() => set({ college: ownCollege ? null : 'mine' })}
              >
                {t('feed.reasons.college')}
              </Chip>
            ) : null}
          </ChipGroup>
        </div>
        <Posts
          options={{
            latest,
            type,
            semester: ownSemester ? student.semester : null,
            college: ownCollege ? (student?.college_id ?? null) : null,
          }}
          onClear={showAll}
        />
      </div>
      <aside aria-label={t('feed.side')} className="space-y-5 lg:sticky lg:top-24 lg:self-start">
        <OpenRequests />
        <SideCard title={t('feed.browse')}>
          <ul className="space-y-1">
            {materialTypes.map((item) => {
              const Icon = typeLooks[item].icon;
              return (
                <li key={item}>
                  <Link
                    to={`/explore?type=${item}`}
                    className="-mx-2 flex items-center gap-3 rounded-xl p-2 font-semibold hover:bg-accent"
                  >
                    <span className="tile size-10!">
                      <Icon aria-hidden className="size-4.5" />
                    </span>
                    {t(`feed.types.${item}`)}
                  </Link>
                </li>
              );
            })}
          </ul>
        </SideCard>
      </aside>
    </div>
  );
}
