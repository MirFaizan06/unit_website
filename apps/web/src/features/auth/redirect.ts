/** Where to go after signing in. Only paths inside the app, so a link cannot send people away. */
export function safeNext(value: string | null): string {
  if (!value || !value.startsWith('/')) return '/feed';
  if (!URL.canParse(value, window.location.origin)) return '/feed';
  const url = new URL(value, window.location.origin);
  // A path such as "/.//other.site" is cleaned up to "//other.site", which is another site again.
  if (url.origin !== window.location.origin || url.pathname.startsWith('//')) return '/feed';
  return url.pathname + url.search;
}
