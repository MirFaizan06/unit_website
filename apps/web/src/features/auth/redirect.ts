/** Where to go after signing in. Only paths inside the app, so a link cannot send people away. */
export function safeNext(value: string | null): string {
  if (!value || !value.startsWith('/')) return '/feed';
  const url = new URL(value, window.location.origin);
  return url.origin === window.location.origin ? url.pathname + url.search : '/feed';
}
