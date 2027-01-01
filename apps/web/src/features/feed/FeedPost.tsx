import { Download, Sparkles, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Avatar } from '@/components/common/Avatar';
import { Button } from '@/components/ui/button';
import { MaterialCover } from '@/features/catalogue/MaterialCover';
import { useFormat } from '@/features/files/format';
import { PersonName } from '@/features/people/PersonName';
import { ReactionBar } from '@/features/reactions/ReactionBar';
import type { FeedItem } from './api';
import { SaveButton } from './SaveButton';

type FeedPostProps = { item: FeedItem; onDismiss?: (() => void) | undefined; busy: boolean };

export function FeedPost({ item, onDismiss, busy }: FeedPostProps) {
  const { t } = useTranslation();
  const format = useFormat();
  const name = <PersonName name={item.uploader_display} verified={item.uploader_verified} />;
  const address = `/materials/${item.slug}`;
  return (
    <article className="surface rounded-3xl">
      <div className="flex items-center gap-3 px-4 pt-4 sm:px-5">
        <Avatar name={item.uploader_display} />
        <div className="min-w-0 flex-1 leading-snug">
          <p className="font-extrabold">
            {item.uploader_id ? (
              <Link to={`/people/${item.uploader_id}`} className="hover:underline">
                {name}
              </Link>
            ) : (
              name
            )}
          </p>
          <p className="truncate text-sm text-muted-foreground">
            <time dateTime={item.cursor_at} title={format.dateTime(item.cursor_at)}>
              {format.ago(item.cursor_at)}
            </time>
            <span aria-hidden> · </span>
            <bdi>{item.college_name ?? item.university_name}</bdi>
          </p>
        </div>
        {onDismiss ? (
          <Button
            variant="ghost"
            size="icon"
            className="-me-2 self-start text-muted-foreground"
            disabled={busy}
            title={t('feed.dismiss')}
            aria-label={t('feed.dismissNamed', { title: item.title })}
            onClick={onDismiss}
          >
            <X aria-hidden />
          </Button>
        ) : null}
      </div>
      <div className="px-4 py-3 sm:px-5">
        <h2 className="font-sans text-xl leading-snug font-extrabold break-words">
          <Link to={address} className="hover:underline">
            <bdi>{item.title}</bdi>
          </Link>
        </h2>
        {item.description ? (
          <p className="mt-1 line-clamp-3 break-words">
            <bdi>{item.description}</bdi>
          </p>
        ) : null}
      </div>
      {/* The title above is the same link, so this one is only for pointers. */}
      <Link to={address} tabIndex={-1} aria-hidden="true" className="block px-4 sm:px-5">
        <MaterialCover material={item} />
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 pt-3 text-sm text-muted-foreground sm:px-5">
        {item.reasons.length > 0 ? (
          <p className="flex items-center gap-1.5">
            <Sparkles aria-hidden className="size-4 shrink-0 text-primary" />
            <span>{item.reasons.map((reason) => t(`feed.reasons.${reason}`)).join(' · ')}</span>
          </p>
        ) : (
          <span />
        )}
        <p className="flex items-center gap-1.5">
          <Download aria-hidden className="size-4" />
          {t('feed.downloads', { number: format.number(item.download_count) })}
        </p>
      </div>
      <div className="mx-3 mt-3 flex items-start justify-between gap-1 border-t py-2 sm:mx-4">
        <ReactionBar materialId={item.id} slug={item.slug} title={item.title} quiet />
        <SaveButton materialId={item.id} quiet />
        <Button asChild size="sm">
          <Link to={address}>
            {t('feed.open')}
            <span className="sr-only">: {item.title}</span>
          </Link>
        </Button>
      </div>
    </article>
  );
}
