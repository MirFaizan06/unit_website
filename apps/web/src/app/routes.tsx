import type { RouteObject } from 'react-router';
import { PageLoading } from '@/components/common/PageLoading';
import { SiteLayout } from '@/components/layout/SiteLayout';
import { RequireAccount, SignedOutOnly } from '@/features/auth/guards';
import { InstitutionPage } from '@/features/catalogue/InstitutionPage';
import { ErrorPage } from '@/routes/ErrorPage';
import { HomePage } from '@/routes/HomePage';
import { NotFoundPage } from '@/routes/NotFoundPage';

// Loaded only when opened, so visitors who browse do not download the account forms.
const authPage =
  (name: 'SignInPage' | 'SignUpPage' | 'ForgotPasswordPage' | 'ResetPasswordPage') => async () => ({
    Component: (await import('@/features/auth/AuthPages'))[name],
  });

export const routes: RouteObject[] = [
  {
    errorElement: <ErrorPage />,
    hydrateFallbackElement: <PageLoading />,
    children: [
      {
        element: <SiteLayout wide />,
        children: [{ index: true, element: <HomePage /> }],
      },
      {
        element: <SiteLayout />,
        children: [
          {
            element: <SignedOutOnly />,
            children: [
              { path: 'sign-in', lazy: authPage('SignInPage') },
              { path: 'sign-up', lazy: authPage('SignUpPage') },
              { path: 'forgot-password', lazy: authPage('ForgotPasswordPage') },
            ],
          },
          { path: 'reset-password', lazy: authPage('ResetPasswordPage') },
          {
            element: <RequireAccount onboarding />,
            children: [
              {
                path: 'onboarding',
                lazy: async () => ({
                  Component: (await import('@/features/onboarding/OnboardingPage')).OnboardingPage,
                }),
              },
            ],
          },
          ...(['privacy', 'terms', 'guidelines'] as const).map((page) => ({
            path: page,
            lazy: async () => {
              const { LegalPage } = await import('@/features/legal/LegalPage');
              return { element: <LegalPage key={page} page={page} /> };
            },
          })),
          { path: '*', element: <NotFoundPage /> },
          {
            path: 'explore',
            lazy: async () => ({
              Component: (await import('@/features/catalogue/ExplorePage')).ExplorePage,
            }),
          },
          {
            path: 'materials/:slug',
            lazy: async () => ({
              Component: (await import('@/features/catalogue/MaterialPage')).MaterialPage,
            }),
          },
          {
            path: 'contributors',
            lazy: async () => ({
              Component: (await import('@/features/contributors/ContributorsPage'))
                .ContributorsPage,
            }),
          },
          {
            path: 'institutions',
            lazy: async () => ({
              Component: (await import('@/features/institutions/JoinPage')).JoinPage,
            }),
          },
          // The key gives each kind of page its own state when moving between them.
          {
            path: 'universities/:slug',
            element: <InstitutionPage key="universities" kind="universities" />,
          },
          { path: 'colleges/:slug', element: <InstitutionPage key="colleges" kind="colleges" /> },
          {
            element: <RequireAccount />,
            children: [
              {
                path: 'feed',
                lazy: async () => ({
                  Component: (await import('@/features/feed/FeedPage')).FeedPage,
                }),
              },
              {
                path: 'requests',
                lazy: async () => ({
                  Component: (await import('@/features/requests/RequestsPage')).RequestsPage,
                }),
              },
              {
                path: 'saved',
                lazy: async () => ({
                  Component: (await import('@/features/feed/SavedPage')).SavedPage,
                }),
              },
              {
                path: 'following',
                lazy: async () => ({
                  Component: (await import('@/features/people/FollowingPage')).FollowingPage,
                }),
              },
              {
                path: 'people/:id',
                lazy: async () => ({
                  Component: (await import('@/features/people/PersonPage')).PersonPage,
                }),
              },
              {
                path: 'notifications',
                lazy: async () => ({
                  Component: (await import('@/features/notifications/NotificationsPage'))
                    .NotificationsPage,
                }),
              },
              {
                path: 'upload',
                lazy: async () => ({
                  Component: (await import('@/features/files/UploadPage')).UploadPage,
                }),
              },
              {
                path: 'admin',
                lazy: async () => ({
                  Component: (await import('@/features/admin/AdminLayout')).AdminLayout,
                }),
                children: [
                  {
                    index: true,
                    lazy: async () => ({
                      Component: (await import('@/features/admin/OverviewPage')).OverviewPage,
                    }),
                  },
                  {
                    path: 'review',
                    lazy: async () => ({
                      Component: (await import('@/features/files/ReviewPage')).ReviewPage,
                    }),
                  },
                  {
                    path: 'reports',
                    lazy: async () => ({
                      Component: (await import('@/features/admin/QueuePages')).ReportsPage,
                    }),
                  },
                  {
                    path: 'applications',
                    lazy: async () => ({
                      Component: (await import('@/features/admin/QueuePages')).ApplicationsPage,
                    }),
                  },
                  {
                    path: 'institutions',
                    lazy: async () => ({
                      Component: (await import('@/features/admin/InstitutionsPage'))
                        .InstitutionsPage,
                    }),
                  },
                  {
                    path: 'people',
                    lazy: async () => ({
                      Component: (await import('@/features/admin/PeoplePage')).PeoplePage,
                    }),
                  },
                  {
                    path: 'people/:id',
                    lazy: async () => ({
                      Component: (await import('@/features/admin/PeoplePage')).PersonPage,
                    }),
                  },
                  {
                    path: 'materials',
                    lazy: async () => ({
                      Component: (await import('@/features/admin/MaterialsPage')).MaterialsPage,
                    }),
                  },
                  {
                    path: 'lists',
                    lazy: async () => ({
                      Component: (await import('@/features/admin/ListsPage')).ListsPage,
                    }),
                  },
                  {
                    path: 'quotes',
                    lazy: async () => ({
                      Component: (await import('@/features/admin/QuotesPage')).QuotesPage,
                    }),
                  },
                  {
                    path: 'community',
                    lazy: async () => ({
                      Component: (await import('@/features/admin/CommunityPage')).CommunityPage,
                    }),
                  },
                  {
                    path: 'log',
                    lazy: async () => ({
                      Component: (await import('@/features/admin/AuditPage')).AuditPage,
                    }),
                  },
                ],
              },
              {
                path: 'profile',
                lazy: async () => ({
                  Component: (await import('@/features/auth/ProfilePage')).ProfilePage,
                }),
              },
            ],
          },
        ],
      },
    ],
  },
];
