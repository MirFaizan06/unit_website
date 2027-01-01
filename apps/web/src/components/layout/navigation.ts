import { useAuth } from '@/features/auth/context';

/** What a person can open. The first few also stand in the header on wide screens. */
export function useNavigation() {
  const auth = useAuth();
  const account = auth.status === 'signedIn' && auth.account.onboarded ? auth.account : null;
  const always = [
    { to: '/explore', label: 'nav.explore' },
    { to: '/requests', label: 'nav.requests' },
  ] as const;
  if (!account) {
    return {
      account,
      top: [{ to: '/', label: 'nav.home' }, ...always],
      more: [
        { to: '/contributors', label: 'nav.contributors' },
        { to: '/institutions', label: 'institutions.join' },
      ],
    } as const;
  }
  return {
    account,
    top: [{ to: '/feed', label: 'nav.feed' }, ...always, { to: '/saved', label: 'nav.saved' }],
    more: [
      { to: '/following', label: 'nav.following' },
      { to: '/notifications', label: 'nav.notifications' },
      { to: '/contributors', label: 'nav.contributors' },
      { to: '/upload', label: account.can_upload ? 'nav.upload' : 'contributors.join' },
      ...(account.account_type === 'admin' ? [{ to: '/admin', label: 'nav.admin' } as const] : []),
    ],
  } as const;
}
