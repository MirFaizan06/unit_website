import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import page from '../../../api/page.ts';
import { securityHeaders } from './headers.ts';

const vercel = JSON.parse(
  readFileSync(join(import.meta.dirname, '../../../vercel.json'), 'utf8'),
) as { headers: { source: string; headers: { key: string; value: string }[] }[] };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it('fills in link previews on Vercel, and lets the host keep them for a while', async () => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://db.test');
  vi.stubEnv('VITE_APP_URL', 'https://app.test/');
  const asked = vi.fn((input: string | URL) => {
    const address = input.toString();
    return Promise.resolve(
      address.startsWith('https://db.test')
        ? Response.json([{ name: 'College One' }])
        : new Response('<title>App</title><meta name="description" content="x" />'),
    );
  });
  vi.stubGlobal('fetch', asked);
  const response = await page.fetch(
    new Request('https://site.vercel.app/api/page?path=colleges%2Fone&kind=colleges'),
  );
  const text = await response.text();
  expect(text).toContain('<title>College One</title>');
  expect(text).toContain('href="https://app.test/colleges/one"');
  expect(response.headers.get('cache-control')).toContain('s-maxage=300');
  expect(asked.mock.calls[0]?.[0].toString()).toBe('https://site.vercel.app/index.html');
});

it('sends the same security headers from Vercel as from everywhere else', () => {
  const sent = vercel.headers.find(({ source }) => source === '/(.*)')?.headers;
  expect(Object.fromEntries((sent ?? []).map(({ key, value }) => [key, value]))).toEqual(
    securityHeaders,
  );
});
