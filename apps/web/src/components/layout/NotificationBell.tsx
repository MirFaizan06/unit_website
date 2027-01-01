import { Bell } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router';
import { useAuth } from '@/features/auth/context';
import { useUnread } from '@/features/notifications/api';

export function NotificationBell() {
  const { t } = useTranslation();
  const auth = useAuth();
  const unread = useUnread();
  if (auth.status !== 'signedIn' || !auth.account.onboarded) return null;
  const count = unread > 99 ? '99+' : String(unread);
  return (
    <NavLink
      to="/notifications"
      aria-label={
        unread > 0 ? t('notifications.unread', { number: count }) : t('nav.notifications')
      }
      className="relative grid size-12 shrink-0 place-items-center rounded-xl hover:bg-accent aria-[current=page]:bg-primary-soft"
    >
      <Bell aria-hidden className="size-5.5" />
      {unread > 0 ? (
        <span
          aria-hidden
          className="absolute end-1 top-1 rounded-full bg-brand px-1.5 text-xs leading-5 font-extrabold"
        >
          {count}
        </span>
      ) : null}
    </NavLink>
  );
}
