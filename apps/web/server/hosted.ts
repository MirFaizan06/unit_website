import { handle } from './index.ts';

// The same link previews and sitemap for hosts that run ordinary Node functions, such as
// Vercel (api/page.ts) and Netlify (netlify/functions/page.ts). They use the settings the
// app was built with, so there is nothing more to fill in.

/** Kept for a while by the host, so a shared link does not ask the database every time. */
const MINUTES = 5;

/** The address comes as `path`, because the hosts do not agree on what they pass along. */
export async function servePage(request: Request, path: string): Promise<Response> {
  const site = new URL(request.url).origin;
  const cookie = request.headers.get('cookie');
  const response = await handle(new Request(new URL(path, site)), {
    ASSETS: {
      // The cookie is what opens a preview that the host keeps behind its own sign-in.
      fetch: () => fetch(new URL('/index.html', site), cookie ? { headers: { cookie } } : {}),
    },
    SUPABASE_URL: process.env['VITE_SUPABASE_URL'] ?? '',
    SUPABASE_ANON_KEY: process.env['VITE_SUPABASE_ANON_KEY'] ?? '',
    APP_URL: (process.env['VITE_APP_URL'] || site).replace(/\/$/, ''),
  });
  if (response.status === 200) {
    response.headers.set('cache-control', `public, max-age=0, s-maxage=${MINUTES * 60}`);
  }
  // These describe the page as it was fetched, not as it is sent.
  response.headers.delete('content-encoding');
  response.headers.delete('content-length');
  response.headers.delete('etag');
  return response;
}
