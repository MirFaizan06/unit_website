import { useTranslation } from 'react-i18next';
import { Link, NavLink } from 'react-router';
import { Avatar } from '@/components/common/Avatar';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/context';
import { cn } from '@/lib/utils';
import { BrandMark } from './BrandMark';
import { LanguageSwitcher } from './LanguageSwitcher';
import { useNavigation } from './navigation';
import { NotificationBell } from './NotificationBell';
import { PageTransition } from './PageTransition';
import { SiteFooter } from './SiteFooter';
import { SiteMenu } from './SiteMenu';
import { SkipLink } from './SkipLink';

/** One header and footer for the whole site. `wide` lets a page colour the full width itself. */
export function SiteLayout({ wide = false }: { wide?: boolean }) {
  const { t } = useTranslation();
  const signedOut = useAuth().status === 'signedOut';
  const { account, top } = useNavigation();
  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <header className="sticky top-0 z-20 border-b-2 border-brand bg-card">
        <div className="wrap flex h-18 items-center gap-2 sm:gap-3">
          <BrandMark />
          <nav
            aria-label={t('nav.label')}
            className="ms-auto hidden gap-7 pe-3 font-semibold lg:gap-8 min-[56rem]:flex"
          >
            {top.map(({ to, label }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                className="border-b-3 border-transparent py-0.5 hover:border-border aria-[current=page]:border-brand"
              >
                {t(label)}
              </NavLink>
            ))}
          </nav>
          <div className="ms-auto flex items-center gap-2 min-[56rem]:ms-0">
            <LanguageSwitcher className="hidden sm:flex" />
            {signedOut ? (
              <Button asChild className="px-4">
                <Link to="/sign-in">{t('auth.signIn')}</Link>
              </Button>
            ) : null}
            <NotificationBell />
            {account ? (
              <NavLink
                to="/profile"
                aria-label={t('nav.profile')}
                className="rounded-full border-2 border-transparent p-0.5 hover:border-border aria-[current=page]:border-brand"
              >
                <Avatar name={account.display_name} />
              </NavLink>
            ) : null}
            <SiteMenu />
          </div>
        </div>
      </header>
      <main
        id="content"
        tabIndex={-1}
        className={cn('flex-1 outline-none', !wide && 'wrap pt-8 pb-16')}
      >
        <PageTransition />
      </main>
      <SiteFooter />
    </div>
  );
}
