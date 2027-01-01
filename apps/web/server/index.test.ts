import { afterEach, expect, it, vi } from 'vitest';
import { handle } from './index.ts';

const html =
  '<head><meta\n name="description"\n content="General" /><title>App</title></head><body></body>';
const env = {
  ASSETS: { fetch: () => Promise.resolve(new Response(html)) },
  SUPABASE_URL: 'https://db.test',
  SUPABASE_ANON_KEY: 'public-key',
  APP_URL: 'https://app.test',
};
const material = {
  title: '"Cells" & <script>$&',
  material_type: 'model_paper',
  subject_name: 'Botany',
  semester: 3,
  college_name: null,
  university_name: 'Uni One',
};
const answer = (body: unknown, status = 200) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status }))),
  );
const get = async (path: string) => {
  const response = await handle(new Request(`https://app.test${path}`), env);
  return { status: response.status, headers: response.headers, text: await response.text() };
};
afterEach(() => vi.unstubAllGlobals());

it('describes shared material, with everything typed by people escaped', async () => {
  answer(material);
  const { status, text } = await get('/materials/cells-1');
  expect(status).toBe(200);
  expect(text).toContain('<title>&#34;Cells&#34; &#38; &#60;script&#62;$&#38;</title>');
  expect(text).toContain('Model paper (unofficial practice), Botany, Semester 3, Uni One');
  expect(text).toContain('<link rel="canonical" href="https://app.test/materials/cells-1" />');
  expect(text).not.toContain('General');
});

it('answers "not found" for material that is gone, and still loads the app', async () => {
  answer(null);
  expect(await get('/materials/gone')).toMatchObject({ status: 404, text: html });
  answer([]);
  expect((await get('/colleges/unknown')).status).toBe(404);
});

it('serves the ordinary page when the database fails or the address is odd', async () => {
  answer({ message: 'no' }, 500);
  expect(await get('/materials/cells-1')).toMatchObject({ status: 200, text: html });
  answer(material);
  expect((await get('/materials/a%22b')).text).toBe(html);
  expect(fetch).not.toHaveBeenCalled();
});

it('lists the public pages for search engines', async () => {
  answer(['/materials/cells-1']);
  const { text, headers } = await get('/sitemap.xml');
  expect(headers.get('content-type')).toBe('application/xml');
  expect(text).toContain('<loc>https://app.test/materials/cells-1</loc>');
  expect(headers.get('x-frame-options')).toBe('DENY');
  answer({}, 500);
  expect((await get('/sitemap.xml')).status).toBe(503);
});
