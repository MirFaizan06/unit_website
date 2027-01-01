import { useQuery } from '@tanstack/react-query';
import { Ban } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { PageLoading } from '@/components/common/PageLoading';
import { Button } from '@/components/ui/button';
import { fetchStatusReason, signOut } from './api';
import { useAuth } from './context';
import { DeleteAccount } from './DeleteAccount';
import { safeNext } from './redirect';

function AccountProblem() {
  const { t } = useTranslation();
  const auth = useAuth();
  return (
    <div className="max-w-2xl">
      <EmptyState
        page
        failed
        title={t('errors.accountTitle')}
        text={t('errors.accountText')}
        action={
          auth.status === 'error' ? (
            <div className="flex flex-wrap gap-2">
              <Button onClick={auth.retry}>{t('common.tryAgain')}</Button>
              <Button variant="outline" onClick={() => void signOut()}>
                {t('auth.signOut')}
              </Button>
            </div>
          ) : null
        }
      />
    </div>
  );
}

function Suspended({ id }: { id: string }) {
  const { t } = useTranslation();
  const reason = useQuery({
    queryKey: ['account', 'status-reason', id],
    queryFn: () => fetchStatusReason(id),
  });
  return (
    <div className="max-w-2xl space-y-8">
      <EmptyState
        page
        icon={Ban}
        title={t('errors.suspendedTitle')}
        text={
          reason.data ? `${t('errors.suspendedReason')} ${reason.data}` : t('errors.suspendedText')
        }
        action={
          <Button variant="outline" onClick={() => void signOut()}>
            {t('auth.signOut')}
          </Button>
        }
      />
      <DeleteAccount />
    </div>
  );
}

/** Convenience for the person using the app. The database enforces access on its own. */
export function RequireAccount({ onboarding = false }: { onboarding?: boolean }) {
  const auth = useAuth();
  const { pathname, search } = useLocation();
  if (auth.status === 'loading') return <PageLoading />;
  if (auth.status === 'error') return <AccountProblem />;
  if (auth.status === 'signedOut') {
    return <Navigate replace to={`/sign-in?${new URLSearchParams({ next: pathname + search })}`} />;
  }
  if (auth.account.account_status !== 'active') return <Suspended id={auth.account.id} />;
  if (!onboarding && !auth.account.onboarded) return <Navigate replace to="/onboarding" />;
  if (onboarding && auth.account.onboarded) {
    return <Navigate replace to={auth.account.institution ? '/upload' : '/feed'} />;
  }
  return <Outlet />;
}

export function SignedOutOnly() {
  const auth = useAuth();
  const [params] = useSearchParams();
  if (auth.status === 'loading') return <PageLoading />;
  if (auth.status === 'signedIn') return <Navigate replace to={safeNext(params.get('next'))} />;
  return <Outlet />;
}
