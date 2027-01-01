import { securityHeaders } from './headers.ts';

// The app itself is static files. This small Worker runs only for the addresses that get
// shared or searched, and puts the right title and description into the page before it is
// sent: chat apps do not run JavaScript, so they would show every link the same way.
// If anything here fails, the ordinary page is served.

type Env = {
  ASSETS: { fetch: (request: Request) => Promise<Response> };
  SUPABASE_URL: string;
  /** The public key, the same one the browser uses. It can only read what visitors can. */
  SUPABASE_ANON_KEY: string;
  APP_URL: string;
};
type Page = { title: string; description: string };

const typeNames: Record<string, string> = {
  pyq: 'Previous year paper',
  notes: 'Notes',
  model_paper: 'Model paper (unofficial practice)',
  mock_test: 'Mock test (unofficial practice)',
};

export const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

async function database(env: Env, path: string, body?: object): Promise<unknown> {
  const response = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { apikey: env.SUPABASE_ANON_KEY, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : null,
    signal: AbortSignal.timeout(2000),
  });
  if (!response.ok) throw new Error(`Database answered ${response.status}`);
  return response.json();
}

/** Null when there is no such page. */
async function describe(env: Env, kind: string, slug: string): Promise<Page | null> {
  if (kind === 'materials') {
    const found = (await database(env, 'rpc/material_by_slug', { p_slug: slug })) as {
      title: string;
      material_type: string;
      subject_name: string;
      semester: number;
      college_name: string | null;
      university_name: string;
    } | null;
    return (
      found && {
        title: found.title,
        description: [
          typeNames[found.material_type],
          found.subject_name,
          `Semester ${found.semester}`,
          found.college_name,
          found.university_name,
        ]
          .filter(Boolean)
          .join(', '),
      }
    );
  }
  const query = new URLSearchParams({ select: 'name', slug: `eq.${slug}` });
  const [found] = (await database(env, `${kind}?${query}`)) as { name: string }[];
  return found
    ? {
        title: found.name,
        description: `Past papers, notes and practice papers for ${found.name}.`,
      }
    : null;
}

export function fillPage(html: string, page: Page, address: string) {
  const title = escapeHtml(page.title);
  const description = escapeHtml(page.description);
  const url = escapeHtml(address);
  // Replacing through functions, because "$&" in a title would otherwise be special.
  return html
    .replace(/<title>[^<]*<\/title>/, () => `<title>${title}</title>`)
    .replace(/<meta\s+name="description"[^>]*>/, () =>
      [
        `<meta name="description" content="${description}" />`,
        `<link rel="canonical" href="${url}" />`,
        `<meta property="og:type" content="website" />`,
        `<meta property="og:title" content="${title}" />`,
        `<meta property="og:description" content="${description}" />`,
        `<meta property="og:url" content="${url}" />`,
      ].join('\n    '),
    );
}

async function sitemap(env: Env) {
  const paths = (await database(env, 'rpc/sitemap_paths', {})) as string[];
  const urls = ['/', '/explore', '/contributors', '/privacy', '/terms', '/guidelines', ...paths]
    .map((path) => `<url><loc>${escapeHtml(env.APP_URL + path)}</loc></url>`)
    .join('');
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`,
    { headers: { 'content-type': 'application/xml', 'cache-control': 'public, max-age=3600' } },
  );
}

export async function handle(request: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(request.url);
  let response: Response;
  if (pathname === '/sitemap.xml') {
    response = await sitemap(env).catch(() => new Response('Try again later', { status: 503 }));
  } else {
    const page = await env.ASSETS.fetch(request);
    response = page;
    const [, kind, slug] =
      /^\/(materials|universities|colleges)\/([a-z0-9-]{1,120})\/?$/.exec(pathname) ?? [];
    if (kind && slug && request.method === 'GET' && page.status === 200) {
      try {
        const details = await describe(env, kind, slug);
        const headers = new Headers({
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'public, max-age=0, must-revalidate',
        });
        const html = await page.clone().text();
        // A real "not found" keeps taken-down material out of search engines.
        response = details
          ? new Response(fillPage(html, details, `${env.APP_URL}/${kind}/${slug}`), { headers })
          : new Response(html, { status: 404, headers });
      } catch {
        // Not reachable or not set up: the app loads and explains by itself.
      }
    }
  }
  const result = new Response(response.body, response);
  for (const [name, value] of Object.entries(securityHeaders)) result.headers.set(name, value);
  return result;
}

export default { fetch: handle };
