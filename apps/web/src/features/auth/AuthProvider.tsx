import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { endUnknownSession, fetchAccount, watchSession } from './api';
import { AuthContext, type AuthState } from './context';

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  // undefined: still reading the stored session
  const [userId, setUserId] = useState<string | null | undefined>(undefined);

  // True when the server ended the sign-in, so the sign-in page can say why it is shown.
  const [ended, setEnded] = useState(false);

  useEffect(
    () =>
      watchSession((session) => {
        setUserId(session?.user.id ?? null);
        if (session) setEnded(false);
      }),
    [],
  );

  // Another person's data must not stay in memory after signing out.
  useEffect(() => {
    if (userId === null) queryClient.removeQueries({ queryKey: ['account'] });
  }, [userId, queryClient]);

  const account = useQuery({
    queryKey: ['account', userId],
    queryFn: fetchAccount,
    enabled: typeof userId === 'string',
    retry: 1,
    // Keeps trying by itself, so the page recovers when the connection does.
    refetchInterval: (query) => (query.state.status === 'error' ? 5000 : false),
  });

  // A refused request, or an account that does not load, can mean the sign-in no longer exists.
  const failed = account.isError;
  useEffect(() => {
    if (typeof userId !== 'string') return undefined;
    let checking = false;
    const check = async () => {
      if (checking) return;
      checking = true;
      if (await endUnknownSession()) setEnded(true);
      checking = false;
    };
    if (failed) void check();
    const listen = () => void check();
    window.addEventListener('arp:refused', listen);
    return () => window.removeEventListener('arp:refused', listen);
  }, [userId, failed]);

  let state: AuthState;
  if (userId === undefined) state = { status: 'loading' };
  else if (userId === null) state = { status: 'signedOut', ended };
  else if (account.data) state = { status: 'signedIn', account: account.data };
  else if (account.isError) state = { status: 'error', retry: () => void account.refetch() };
  else state = { status: 'loading' };

  return <AuthContext value={state}>{children}</AuthContext>;
}
