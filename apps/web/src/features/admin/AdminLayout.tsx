import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, Outlet, useLocation } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { PageLoading } from '@/components/common/PageLoading';
import { Button } from '@/components/ui/button';
import { useAccount } from '@/features/auth/context';
import { useSecondStep } from '@/features/auth/secondStep';
import { tabClass } from '@/components/common/ViewTabs';
import { cn } from '@/lib/utils';
import { NotFoundPage } from '@/routes/NotFoundPage';
import { SecondStepPage } from './SecondStepPage';

const tabs = [
  { to: '/admin', label: 'admin.overview' },
  { to: '/admin/review', label: 'nav.review' },
  { to: '/admin/reports', label: 'admin.reports' },
  { to: '/admin/applications', label: 'admin.applications' },
  { to: '/admin/institutions', label: 'admin.institutions' },
  { to: '/admin/people', label: 'admin.people' },
  { to: '/admin/materials', label: 'admin.materials' },
  { to: '/admin/lists', label: 'admin.lists' },
  { to: '/admin/quotes', label: 'admin.quotes' },
  { to: '/admin/community', label: 'admin.community' },
  { to: '/admin/log', label: 'admin.log' },
] as const;

/** Everyone else sees the ordinary "not found" page. The database refuses them as well. */
export function AdminLayout() {
  return useAccount().account_type === 'admin' ? <AdminDoor /> : <NotFoundPage />;
}

function AdminDoor() {
  const { t } = useTranslation();
  const step = useSecondStep();
  if (step.isError) {
    return (
      <EmptyState
        failed
        title={t('catalogue.failedTitle')}
        text={t('errors.generic')}
        action={<Button onClick={() => void step.refetch()}>{t('common.tryAgain')}</Button>}
      />
    );
  }
  if (!step.data) return <PageLoading />;
  return step.data.status === 'done' ? <AdminTabs /> : <SecondStepPage step={step.data} />;
}

function AdminTabs() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const nav = useRef<HTMLElement>(null);
  // On phones the tabs scroll sideways, so bring the open one into view.
  useEffect(() => {
    nav.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [pathname]);
  return (
    <div>
      <nav
        ref={nav}
        aria-label={t('nav.admin')}
        className="mb-8 flex gap-x-6 overflow-x-auto border-b [scrollbar-width:none]"
      >
        {tabs.map(({ to, label }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/admin'}
            className={({ isActive }) =>
              cn(tabClass, isActive ? 'border-brand' : 'border-transparent text-muted-foreground')
            }
          >
            {t(label)}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}
