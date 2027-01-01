import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Notice } from '@/components/common/Notice';
import { Avatar } from '@/components/common/Avatar';
import { PageHeader } from '@/components/common/PageHeader';
import { PageLoading } from '@/components/common/PageLoading';
import { Button } from '@/components/ui/button';
import { useAccount } from '@/features/auth/context';
import { errorKey } from '@/features/auth/errors';
import { useFormat } from '@/features/files/format';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useBlock, usePerson } from './api';
import { BadgeList } from './BadgeList';
import { FollowButton } from './PeopleList';
import { PersonMaterials } from './PersonMaterials';
import { PersonName } from './PersonName';

function BlockAction({ id, name }: { id: string; name: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const block = useBlock(id, () => void navigate('/following?view=blocked'));
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <Button variant="ghost" size="sm" onClick={() => setAsking(true)}>
        {t('people.block')}
      </Button>
    );
  }
  return (
    <div className="space-y-4 rounded-2xl border bg-card p-4">
      <p>{t('people.blockExplain', { name })}</p>
      {block.isError ? <Notice tone="error">{t(errorKey(block.error))}</Notice> : null}
      <div className="flex flex-wrap gap-2">
        <Button disabled={block.isPending} onClick={() => block.mutate(true)}>
          {t('people.block')}
        </Button>
        <Button variant="ghost" onClick={() => setAsking(false)}>
          {t('common.cancel')}
        </Button>
      </div>
    </div>
  );
}

export function PersonPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const account = useAccount();
  const format = useFormat();
  const query = usePerson(id);
  const person = query.data;
  usePageTitle(person?.display_name);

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
  if (!person) return <EmptyState page title={t('people.goneTitle')} text={t('people.goneText')} />;
  const own = person.id === account.id;
  const numbers = [
    ['people.published', person.published],
    ['people.followers', person.followers],
    ['people.following', person.following_count],
  ] as const;
  return (
    <div className="space-y-8">
      {own && !person.is_public ? (
        <Notice tone="warning">
          {t('people.onlyYou')}{' '}
          <Link to="/profile" className="font-medium underline underline-offset-4">
            {t('people.changeThis')}
          </Link>
        </Notice>
      ) : null}
      <PageHeader
        lead={<Avatar name={person.display_name} size="lg" />}
        title={
          <span className="font-sans">
            <PersonName name={person.display_name} verified={person.is_verified} />
          </span>
        }
        text={
          <>
            {t(`admin.types.${person.account_type}`)}
            {person.university_name ? (
              <>
                {', '}
                <bdi>{person.university_name}</bdi>
              </>
            ) : null}
          </>
        }
        action={own ? null : <FollowButton person={person} />}
      >
        {person.bio ? (
          <p dir="auto" className="mb-5 max-w-prose break-words whitespace-pre-line">
            {person.bio}
          </p>
        ) : null}
        <dl className="flex flex-wrap gap-3">
          {numbers.map(([label, value]) => (
            <div
              key={label}
              className="flex flex-col-reverse rounded-2xl bg-primary-soft px-5 py-2.5"
            >
              <dt className="text-sm">{t(label)}</dt>
              <dd className="text-xl font-extrabold">{format.number(value)}</dd>
            </div>
          ))}
        </dl>
      </PageHeader>
      <BadgeList badges={person.badges} />
      <section>
        <h2 className="mb-3 text-2xl font-extrabold">{t('people.materials')}</h2>
        <PersonMaterials
          person={person.id}
          empty={<p className="text-muted-foreground">{t('people.noMaterials')}</p>}
        />
      </section>
      {own ? null : <BlockAction id={person.id} name={person.display_name} />}
    </div>
  );
}
