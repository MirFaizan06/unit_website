import {
  BellOff,
  Award,
  CircleHelp,
  FileText,
  Megaphone,
  Send,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';
import { createElement, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/common/PageHeader';
import { PageLoading } from '@/components/common/PageLoading';
import { Button } from '@/components/ui/button';
import { useAccount } from '@/features/auth/context';
import { useFormat } from '@/features/files/format';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useLocale } from '@/i18n';
import { cn } from '@/lib/utils';
import { useMarkRead, useNotifications, type Notification } from './api';

function look(type: Notification['type']): LucideIcon {
  if (type.startsWith('request')) return CircleHelp;
  if (type.startsWith('teacher') || type.startsWith('application')) return ShieldCheck;
  if (type === 'material_shared') return Send;
  if (type === 'badge_earned') return Award;
  if (type === 'announcement') return Megaphone;
  return FileText;
}

function target(item: Notification, own: string) {
  if (item.material_slug) return `/materials/${item.material_slug}`;
  if (item.type.startsWith('request')) return '/requests?view=mine';
  if (item.type === 'badge_earned') return `/people/${own}`;
  if (item.type === 'announcement') return null;
  return '/upload';
}

function Item({ item }: { item: Notification }) {
  const { t } = useTranslation();
  const [locale] = useLocale();
  const format = useFormat();
  const to = target(item, useAccount().id);
  const text =
    item.type === 'announcement'
      ? ((locale === 'ur' ? item.text_ur : null) ?? item.text_en)
      : t(`notifications.types.${item.type}`, {
          name: item.actor_name ?? '',
          title: item.material_title ?? '',
          request: item.request_title ?? '',
          badge: item.badge_code ? t(`badges.names.${item.badge_code}`) : '',
        });
  return (
    <li
      className={cn(
        'relative flex items-start gap-4 px-4 py-4 hover:bg-accent sm:px-5',
        item.unread && 'bg-primary-soft',
      )}
    >
      <span aria-hidden className={cn('tile', item.unread && 'bg-brand')}>
        {createElement(look(item.type), { className: 'size-5.5' })}
      </span>
      <div className="min-w-0 flex-1">
        <p dir="auto" className={cn('break-words', item.unread && 'font-semibold')}>
          {item.unread ? <span className="sr-only">{t('notifications.new')}: </span> : null}
          {to ? (
            <Link to={to} className="after:absolute after:inset-0">
              {text}
            </Link>
          ) : (
            text
          )}
        </p>
        <p className="mt-0.5 text-sm text-muted-foreground">
          <time dateTime={item.created_at} title={format.dateTime(item.created_at)}>
            {format.ago(item.created_at)}
          </time>
        </p>
      </div>
    </li>
  );
}

export function NotificationsPage() {
  const { t } = useTranslation();
  const query = useNotifications();
  const markRead = useMarkRead();
  usePageTitle(t('nav.notifications'));
  const newest = query.data?.some((item) => item.unread) ? query.data[0]?.created_at : undefined;
  useEffect(() => {
    // Nothing is lost if this fails: they simply stay unread.
    if (newest) void markRead(newest).catch(() => undefined);
  }, [newest, markRead]);
  return (
    <div className="max-w-3xl">
      <PageHeader title={t('nav.notifications')} />
      {query.isError ? (
        <EmptyState
          failed
          title={t('catalogue.failedTitle')}
          text={t('errors.generic')}
          action={<Button onClick={() => void query.refetch()}>{t('common.tryAgain')}</Button>}
        />
      ) : !query.data ? (
        <PageLoading />
      ) : query.data.length === 0 ? (
        <EmptyState
          icon={BellOff}
          title={t('notifications.emptyTitle')}
          text={t('notifications.emptyText')}
        />
      ) : (
        <ul className="divide-y overflow-hidden surface">
          {query.data.map((item) => (
            <Item key={item.id} item={item} />
          ))}
        </ul>
      )}
    </div>
  );
}
