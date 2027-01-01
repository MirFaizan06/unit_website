import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Direction } from 'radix-ui';
import { useState, type ReactNode } from 'react';
import { isOffline } from '@/features/auth/errors';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { useLocale } from '@/i18n';
import { locales } from '@/i18n/locales';

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60_000,
            refetchOnWindowFocus: false,
            // A page that got no answer keeps trying, so it recovers when the connection does.
            refetchInterval: ({ state }) =>
              state.status === 'error' && isOffline(state.error) ? 5000 : false,
          },
        },
      }),
  );
  const [locale] = useLocale();
  return (
    <QueryClientProvider client={queryClient}>
      <Direction.Provider dir={locales[locale].dir}>
        <AuthProvider>{children}</AuthProvider>
      </Direction.Provider>
    </QueryClientProvider>
  );
}
