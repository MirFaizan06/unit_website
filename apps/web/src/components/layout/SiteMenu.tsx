import { ChevronRight, LogIn, Menu, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink } from 'react-router';
import { Avatar } from '@/components/common/Avatar';
import { Button } from '@/components/ui/button';
import { signOut } from '@/features/auth/api';
import { useAuth } from '@/features/auth/context';
import { LanguageSwitcher } from './LanguageSwitcher';
import { useNavigation } from './navigation';

/** Every page, in a panel from the end of the screen. It opens the same way on all screens. */
export function SiteMenu() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const signedOut = useAuth().status === 'signedOut';
  const { account, top, more } = useNavigation();
  const close = () => setOpen(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button variant="outline" size="icon" className="size-12" aria-label={t('nav.openMenu')}>
          <Menu aria-hidden className="size-6.5!" strokeWidth={2.4} />
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-foreground/60" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-y-0 end-0 z-50 flex w-[min(20rem,88vw)] flex-col overflow-y-auto rounded-s-3xl bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
        >
          <div className="mb-4 flex items-center justify-between">
            <Dialog.Title className="text-2xl font-extrabold">{t('nav.menu')}</Dialog.Title>
            <Dialog.Close asChild>
              <Button variant="soft" size="icon" aria-label={t('common.close')}>
                <X aria-hidden />
              </Button>
            </Dialog.Close>
          </div>
          {account ? (
            <NavLink
              to="/profile"
              onClick={close}
              className="mb-2 flex items-center gap-3.5 rounded-2xl border-2 border-foreground bg-primary-soft p-4"
            >
              <Avatar name={account.display_name} />
              <span className="min-w-0 flex-1">
                <bdi className="block truncate font-extrabold">{account.display_name}</bdi>
                <span className="block text-sm text-muted-foreground">{t('nav.profile')}</span>
              </span>
              <ChevronRight aria-hidden className="size-4.5 shrink-0 rtl:rotate-180" />
            </NavLink>
          ) : signedOut ? (
            <Link
              to="/sign-in"
              onClick={close}
              className="mb-2 flex items-center gap-3.5 rounded-2xl border-2 border-foreground bg-primary-soft p-4"
            >
              <LogIn aria-hidden className="size-7 shrink-0 rtl:rotate-180" />
              <span>
                <span className="block text-lg font-extrabold">{t('auth.signIn')}</span>
                <span className="block text-sm text-muted-foreground">{t('auth.signUpIntro')}</span>
              </span>
            </Link>
          ) : null}
          <nav aria-label={t('nav.menu')}>
            {[...top, ...more].map(({ to, label }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                onClick={close}
                className="flex min-h-13 items-center border-b font-semibold hover:text-primary aria-[current=page]:text-primary"
              >
                {t(label)}
              </NavLink>
            ))}
          </nav>
          <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-6">
            <LanguageSwitcher />
            {account ? (
              <Button
                variant="link"
                size="sm"
                className="px-1"
                onClick={() => {
                  close();
                  void signOut();
                }}
              >
                {t('auth.signOut')}
              </Button>
            ) : null}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
