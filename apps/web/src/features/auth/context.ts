import { createContext, use } from 'react';
import type { Account } from './api';

export type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut'; ended?: boolean }
  | { status: 'error'; retry: () => void }
  | { status: 'signedIn'; account: Account };

export const AuthContext = createContext<AuthState>({ status: 'loading' });
export const useAuth = () => use(AuthContext);

/** Only for pages inside RequireAccount, which guarantees an account. */
export function useAccount(): Account {
  const auth = useAuth();
  if (auth.status !== 'signedIn') throw new Error('useAccount used outside RequireAccount');
  return auth.account;
}
