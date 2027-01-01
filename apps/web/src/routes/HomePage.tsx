import { ArrowRight, Check, Search, Share2 } from 'lucide-react';
import { useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { Avatar } from '@/components/common/Avatar';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import { brand } from '@/config/brand';
import { isConnected } from '@/features/auth/api';
import { useAuth } from '@/features/auth/context';
import { materialTypes, type MaterialCardData } from '@/features/catalogue/api';
import { noFilters } from '@/features/catalogue/filters';
import { typeLooks } from '@/features/catalogue/MaterialCover';
import { MaterialList } from '@/features/catalogue/MaterialList';
import { isPractice } from '@/features/catalogue/TypeBadge';
import { useContributors } from '@/features/contributors/api';
import { useFormat } from '@/features/files/format';
import { useHomeInstitutions } from '@/features/institutions/api';
import { HomeInstitutions } from '@/features/institutions/HomeInstitutions';
import { usePageTitle } from '@/hooks/usePageTitle';
import { parseEnv } from '@/lib/env';
import { cn } from '@/lib/utils';

const textKeys = { pyq: 'pyq', notes: 'notes', model_paper: 'model', mock_test: 'mock' } as const;
const steps = ['find', 'get', 'share', 'ask'] as const;
const arrow = 'size-4.5 shrink-0 rtl:rotate-180';

function HeroSearch() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const universities = useHomeInstitutions().data?.universities ?? [];
  const [university, setUniversity] = useState<string | null>(null);
  const chosen = universities.find((item) => item.slug === university)?.name;

  function handleSearch(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const wanted = new URLSearchParams();
    const q = String(form.get('q') ?? '').trim();
    if (q) wanted.set('q', q);
    if (university) wanted.set('university', university);
    void navigate(wanted.size > 0 ? `/explore?${wanted}` : '/explore');
  }
  const pill = 'h-12 min-w-0 rounded-full border-0 bg-card text-[0.9375rem] text-foreground';
  return (
    <form role="search" onSubmit={handleSearch} className="mb-7 flex gap-2">
      <input
        name="q"
        type="search"
        dir="auto"
        maxLength={100}
        aria-label={t('home.searchLabel')}
        placeholder={t('common.search')}
        className={cn(pill, 'flex-1 px-5 text-start placeholder:text-muted-foreground')}
      />
      {universities.length > 0 ? (
        <Combobox
          aria-label={[t('place.university'), chosen].filter(Boolean).join(': ')}
          className={cn(pill, 'w-28 shrink-0 ps-4 pe-3 font-semibold min-[22rem]:w-34 sm:w-40')}
          groups={[
            {
              options: universities.map((item) => ({ id: item.slug, name: item.name })),
            },
          ]}
          value={university}
          placeholder={t('place.university')}
          searchPlaceholder={t('place.searchUniversity')}
          clearLabel={t('catalogue.any')}
          onSelect={setUniversity}
          onClear={() => setUniversity(null)}
        />
      ) : null}
      <Button type="submit" variant="dark" className="max-sm:size-12 max-sm:px-0">
        <Search aria-hidden className="sm:hidden" />
        <span className="max-sm:sr-only">{t('common.search')}</span>
      </Button>
    </form>
  );
}

/** The newest material, set like the front page of a paper: one lead and three beside it. */
function FrontPage({ items }: { items: MaterialCardData[] }) {
  const { t } = useTranslation();
  const format = useFormat();
  const [lead, ...others] = items;
  const story = (item: MaterialCardData, big = false) => (
    <article key={item.id} className="relative border-b py-4">
      <p className="text-sm font-extrabold text-primary">
        {t(`types.${item.material_type}`)}
        {isPractice(item.material_type) ? ` · ${t('home.unofficial')}` : null}
      </p>
      <h3
        className={cn(
          'my-1 font-sans font-extrabold break-words',
          big ? 'text-3xl leading-[1.08]! sm:text-4xl' : 'text-lg leading-snug!',
        )}
      >
        <Link
          to={`/materials/${item.slug}`}
          className="after:absolute after:inset-0 hover:underline"
        >
          <bdi>{item.title}</bdi>
        </Link>
      </h3>
      <p className={cn(big ? 'mt-2' : 'text-sm text-muted-foreground')}>
        <bdi>{item.subject_name}</bdi>
        {' · '}
        {t('onboarding.semesterNumber', { number: item.semester })}
        {' · '}
        <bdi>{item.college_name ?? item.university_name}</bdi>
      </p>
      {big ? (
        <p className="mt-1 text-sm text-muted-foreground">
          <bdi>{item.uploader_display}</bdi>
          {' · '}
          {format.date(item.cursor_at)}
        </p>
      ) : null}
    </article>
  );
  if (!lead) return null;
  return (
    <div className={cn('grid gap-x-10', others.length > 0 && 'md:grid-cols-[1.5fr_1fr]')}>
      {story(lead, true)}
      <div>{others.map((item) => story(item))}</div>
    </div>
  );
}

function Recent() {
  const { t } = useTranslation();
  return (
    <section className="wrap py-10">
      <div className="mb-4 border-b-3 border-foreground pb-3.5">
        <h2 className="title-hero w-fit border-b-5 border-brand pb-1">{t('home.recent')}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{t('home.recentText')}</p>
      </div>
      <MaterialList
        filters={noFilters}
        limit={4}
        paged={false}
        empty={
          <EmptyState title={t('pages.exploreEmpty.title')} text={t('pages.exploreEmpty.text')} />
        }
      >
        {(items) => <FrontPage items={items} />}
      </MaterialList>
      <Button asChild variant="dark" className="mt-5">
        <Link to="/explore">
          {t('home.browseAll')}
          <ArrowRight aria-hidden className="rtl:rotate-180" />
        </Link>
      </Button>
    </section>
  );
}

/** Who made this, and a place for the next person. The faces wait for the first publisher. */
function Contribute() {
  const { t } = useTranslation();
  const { data } = useContributors(null, isConnected);
  return (
    <section className="dashed p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="rounded-full bg-primary-soft px-3.5 py-1.5 text-sm font-semibold">
          {t('home.thanksTitle')}
        </p>
        {data && data.total > 0 ? (
          <ul className="flex ps-2">
            {data.people.slice(0, 6).map((person, index) => (
              <li key={`${person.name}-${index}`} className="-ms-2">
                <Avatar name={person.name} className="ring-3 ring-card" />
                <span className="sr-only">
                  <bdi>{person.name}</bdi>
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <h2 className="title-section mt-3">{t('contributors.joinTitle')}</h2>
      <p className="mt-1 max-w-prose">{t('home.thanksText')}</p>
      <div className="mt-5 flex flex-wrap gap-3">
        <Button asChild>
          <Link to="/upload">{t('contributors.join')}</Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/contributors">{t('home.thanksLink')}</Link>
        </Button>
      </div>
    </section>
  );
}

function ShareSite() {
  const { t } = useTranslation();
  const [message, setMessage] = useState<string | null>(null);
  const url = parseEnv(import.meta.env).VITE_APP_URL;
  const share = async () => {
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: t(brand.nameKey), url });
      } else {
        await navigator.clipboard.writeText(url);
        setMessage(t('reactions.copied'));
      }
    } catch (error) {
      // Closing the phone's own sheet counts as an error, but nothing went wrong.
      if (!(error instanceof DOMException && error.name === 'AbortError')) setMessage(url);
    }
  };
  return (
    <div className="flex min-h-38 flex-col gap-1.5 rounded-3xl bg-foreground p-5 text-background">
      <h2 className="text-xl font-extrabold">{t('home.shareTitle')}</h2>
      <p>{t('home.shareText')}</p>
      <div className="mt-auto flex flex-wrap items-center gap-3 pt-3">
        <Button
          className="bg-background text-foreground hover:bg-primary-soft"
          onClick={() => void share()}
        >
          {message ? <Check aria-hidden /> : <Share2 aria-hidden />}
          {t('reactions.share')}
        </Button>
        <p role="status" className="text-sm break-all">
          {message}
        </p>
      </div>
    </div>
  );
}

export function HomePage() {
  const { t } = useTranslation();
  const status = useAuth().status;
  usePageTitle(undefined);
  return (
    <>
      <section className="rounded-b-[2rem] bg-brand pt-6 pb-8 md:py-16">
        <div className="wrap grid grid-cols-1 items-center gap-x-14 gap-y-6 md:grid-cols-[1.2fr_1fr]">
          <div>
            <HeroSearch />
            <h1 className="title-hero">{t('home.title')}</h1>
            <p className="mt-3 max-w-prose font-semibold">{t('home.lead')}</p>
            {status === 'loading' ? null : (
              <Button asChild variant="dark" className="mt-6">
                <Link to={status === 'signedIn' ? '/feed' : '/sign-up'}>
                  {t(status === 'signedIn' ? 'home.toFeed' : 'home.join')}
                  <ArrowRight aria-hidden className="rtl:rotate-180" />
                </Link>
              </Button>
            )}
          </div>
          <div>
            <h2 className="sr-only">{t('home.typesTitle')}</h2>
            <ul className="grid gap-2.5">
              {materialTypes.map((type) => {
                const Icon = typeLooks[type].icon;
                return (
                  <li key={type}>
                    <Link
                      to={`/explore?type=${type}`}
                      className="surface lift flex min-h-18 items-center gap-3.5 px-4 py-3"
                    >
                      <span aria-hidden className="tile">
                        <Icon className="size-5.5" />
                      </span>
                      <span className="min-w-0 flex-1 leading-snug">
                        <span className="block font-extrabold">
                          {t(`home.types.${textKeys[type]}.name`)}
                        </span>
                        <span className="block text-sm text-muted-foreground">
                          {t(`home.types.${textKeys[type]}.text`)}
                        </span>
                      </span>
                      <ArrowRight aria-hidden className={arrow} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </section>

      {isConnected ? <HomeInstitutions /> : null}

      {isConnected ? <Recent /> : null}

      <div className="wrap pb-12">
        <section>
          <h2 className="title-section mt-6">{t('home.stepsTitle')}</h2>
          {/* On phones the cards slide sideways, so the keyboard must be able to reach them. */}
          <ol
            tabIndex={0}
            aria-label={t('home.stepsTitle')}
            className="mt-4 grid snap-x snap-mandatory auto-cols-[12.5rem] grid-flow-col gap-3 overflow-x-auto [scrollbar-width:none] md:auto-cols-fr"
          >
            {steps.map((key, index) => (
              <li
                key={key}
                className="flex min-h-62 snap-start flex-col justify-between rounded-3xl border p-5"
              >
                <span aria-hidden>{`0${index + 1}`}</span>
                <div>
                  <h3 className="text-lg font-extrabold">{t(`home.steps.${key}.name`)}</h3>
                  <p className="font-semibold text-muted-foreground">
                    {t(`home.steps.${key}.text`)}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>
        <div className="mt-12">
          <Contribute />
        </div>
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <Link
            to="/requests"
            className="group flex min-h-38 flex-col gap-1.5 rounded-3xl bg-primary-soft p-5"
          >
            <h2 className="text-xl font-extrabold">{t('home.missingTitle')}</h2>
            <p>{t('home.missingText')}</p>
            <span className="mt-auto flex items-center gap-2 pt-3 font-semibold group-hover:underline">
              {t('requests.new')}
              <ArrowRight aria-hidden className={arrow} />
            </span>
          </Link>
          <ShareSite />
        </div>
      </div>
    </>
  );
}
