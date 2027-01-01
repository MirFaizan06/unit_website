import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Avatar } from '@/components/common/Avatar';
import { Button } from '@/components/ui/button';
import { errorKey } from '@/features/auth/errors';
import { useBlock, useFollow, type PersonCard } from './api';
import { PersonName } from './PersonName';

export function FollowButton({ person }: { person: PersonCard }) {
  const { t } = useTranslation();
  const follow = useFollow(person.id);
  return (
    <span className="flex flex-col items-end gap-1">
      <Button
        size="sm"
        variant={person.following ? 'outline' : 'default'}
        disabled={follow.isPending}
        aria-label={t(person.following ? 'people.unfollowNamed' : 'people.followNamed', {
          name: person.display_name,
        })}
        onClick={() => follow.mutate(!person.following)}
      >
        {t(person.following ? 'people.unfollow' : 'people.follow')}
      </Button>
      {follow.isError ? (
        <span role="alert" className="text-sm text-destructive">
          {t(errorKey(follow.error))}
        </span>
      ) : null}
    </span>
  );
}

export function UnblockButton({ person }: { person: PersonCard }) {
  const { t } = useTranslation();
  const block = useBlock(person.id);
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={block.isPending}
      aria-label={t('people.unblockNamed', { name: person.display_name })}
      onClick={() => block.mutate(false)}
    >
      {t('people.unblock')}
    </Button>
  );
}

type PeopleListProps = {
  people: PersonCard[];
  linked?: boolean;
  action: (person: PersonCard) => ReactNode;
};

export function PeopleList({ people, linked = true, action }: PeopleListProps) {
  const { t } = useTranslation();
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {people.map((person) => (
        <li key={person.id} className="surface flex items-center gap-3 p-4">
          <Avatar name={person.display_name} />
          <div className="min-w-0 flex-1">
            {linked ? (
              <Link
                to={`/people/${person.id}`}
                className="font-bold underline-offset-4 hover:underline"
              >
                <PersonName name={person.display_name} verified={person.is_verified} />
              </Link>
            ) : (
              <PersonName name={person.display_name} verified={person.is_verified} />
            )}
            <p className="text-sm text-muted-foreground">
              {t(`admin.types.${person.account_type}`)}
              {person.university_name ? (
                <>
                  {', '}
                  <bdi>{person.university_name}</bdi>
                </>
              ) : null}
            </p>
          </div>
          {action(person)}
        </li>
      ))}
    </ul>
  );
}
