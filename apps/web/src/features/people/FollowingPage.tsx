import { UserPlus, UserSearch } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Notice } from '@/components/common/Notice';
import { PageHeader } from '@/components/common/PageHeader';
import { PageLoading } from '@/components/common/PageLoading';
import { ViewTabs } from '@/components/common/ViewTabs';
import { TextField } from '@/components/forms/Field';
import { Button } from '@/components/ui/button';
import { useAccount } from '@/features/auth/context';
import { usePause } from '@/hooks/usePause';
import { usePageTitle } from '@/hooks/usePageTitle';
import { MIN_NAME, useFindPeople, usePeople, type PeopleKind } from './api';
import { FollowButton, PeopleList, UnblockButton } from './PeopleList';
import { PersonMaterials } from './PersonMaterials';

const views = ['new', 'following', 'followers', 'find', 'blocked'] as const;

function Find() {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const query = usePause(text.trim());
  const found = useFindPeople(query);
  return (
    <div className="space-y-5">
      <TextField
        type="search"
        dir="auto"
        maxLength={80}
        label={t('people.findLabel')}
        hint={t('people.findHint')}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      {query.length < MIN_NAME ? (
        <EmptyState icon={UserSearch} title={t('people.findTitle')} text={t('people.findText')} />
      ) : found.isError ? (
        <Notice tone="error">{t('errors.generic')}</Notice>
      ) : !found.data ? (
        <PageLoading />
      ) : found.data.length === 0 ? (
        <p role="status" className="text-muted-foreground">
          {t('people.nobody')}
        </p>
      ) : (
        <PeopleList people={found.data} action={(person) => <FollowButton person={person} />} />
      )}
    </div>
  );
}

function People({ kind }: { kind: PeopleKind }) {
  const { t } = useTranslation();
  const query = usePeople(kind);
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
  if (query.data.length === 0) {
    return <p className="text-muted-foreground">{t(`people.empty.${kind}`)}</p>;
  }
  return (
    <PeopleList
      people={query.data}
      // Someone you blocked has no page for you to open.
      linked={kind !== 'blocked'}
      action={(person) =>
        kind === 'blocked' ? <UnblockButton person={person} /> : <FollowButton person={person} />
      }
    />
  );
}

export function FollowingPage() {
  const { t } = useTranslation();
  const account = useAccount();
  const [params] = useSearchParams();
  const view = views.find((item) => item === params.get('view')) ?? 'new';
  usePageTitle(t('nav.following'));
  return (
    <>
      <PageHeader title={t('nav.following')} text={t('people.intro')} />
      <ViewTabs
        label={t('nav.following')}
        current={view}
        views={views.map((value) => ({ value, label: t(`people.views.${value}`) }))}
      />
      {view === 'followers' && !account.is_public ? (
        <Notice tone="warning" className="mb-5">
          {t('people.onlyYou')}{' '}
          <Link to="/profile" className="font-medium underline underline-offset-4">
            {t('people.changeThis')}
          </Link>
        </Notice>
      ) : null}
      {view === 'new' ? (
        <PersonMaterials
          person={null}
          empty={
            <EmptyState
              icon={UserPlus}
              title={t('pages.followingEmpty.title')}
              text={t('pages.followingEmpty.text')}
              action={
                <Button asChild>
                  <Link to="?view=find">{t('people.views.find')}</Link>
                </Button>
              }
            />
          }
        />
      ) : view === 'find' ? (
        <Find />
      ) : (
        <People kind={view} />
      )}
    </>
  );
}
