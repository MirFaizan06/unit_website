import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFilters, writeFilters } from '@/features/catalogue/filters';
import { en } from '@/i18n/en';
import { choose } from '@/test/choose';
import { Providers } from './Providers';
import { routes } from './routes';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', () => {
  const rows: Record<string, unknown[]> = {
    universities: [{ id: 'uni-1', name: 'Uni One', slug: 'uni-one', region: 'North' }],
    subjects: [{ id: 'sub-1', name: 'Botany', slug: 'botany' }],
  };
  const query = (data: unknown[]) => {
    const builder = {
      select: () => builder,
      eq: () => builder,
      order: () => builder,
      then: (resolve: (value: object) => void) => resolve({ data, error: null }),
    };
    return builder;
  };
  const auth = {
    onAuthStateChange: (listener: (event: string, session: null) => void) => {
      listener('INITIAL_SESSION', null);
      return { data: { subscription: { unsubscribe: () => undefined } } };
    },
  };
  const client = { auth, rpc, from: (table: string) => query(rows[table] ?? []) };
  return { supabase: client, requireSupabase: () => client };
});

const card = (number: number, changes: object = {}) => ({
  id: `id-${number}`,
  slug: `paper-${number}`,
  title: `Paper ${number}`,
  material_type: 'pyq',
  semester: 3,
  exam_year: 2024,
  exam_session: null,
  subject_name: 'Botany',
  college_name: 'SP College',
  university_name: 'Uni One',
  uploader_display: 'Asha',
  download_count: 0,
  cursor_at: `2026-01-01 00:00:${String(60 - number).padStart(2, '0')}.123456+00`,
  ...changes,
});
const detail = (changes: object = {}) => ({
  ...card(1),
  description: null,
  course_type: null,
  paper_code: 'BOT-301',
  language_code: 'en',
  provenance_status: 'unverified',
  file_size_bytes: 1_500_000,
  page_count: 4,
  published_at: '2026-01-01T00:00:00Z',
  subject_slug: 'botany',
  college_slug: 'sp-college',
  university_slug: 'uni-one',
  uploader_id: null,
  ...changes,
});

let all: object[];
let material: object | null;
let fails: boolean;
const searches = () =>
  rpc.mock.calls
    .filter(([name]) => name === 'search_materials')
    .map(([, args]) => args as Record<string, unknown>);

beforeEach(() => {
  all = [card(1), card(2, { material_type: 'model_paper', exam_year: null })];
  material = detail();
  fails = false;
  rpc.mockReset().mockImplementation((name: string, args: Record<string, unknown>) => {
    if (fails) return Promise.resolve({ data: null, error: { message: 'RAW SERVER TEXT' } });
    if (name === 'material_by_slug') return Promise.resolve({ data: material, error: null });
    if (name === 'colleges_for_university') return Promise.resolve({ data: [], error: null });
    const start = args.p_after_id
      ? all.findIndex((row) => (row as { id: string }).id === args.p_after_id) + 1
      : 0;
    return Promise.resolve({
      data: all.slice(start, start + Number(args.p_limit)),
      error: null,
    });
  });
});

function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <Providers>
      <RouterProvider router={router} />
    </Providers>,
  );
  return router;
}

describe('explore', () => {
  it('sends the filters in the address, and labels practice papers', async () => {
    open('/explore?q=botany&university=uni-one&semester=3&type=pyq&year=2024');
    expect(await screen.findByRole('link', { name: 'Paper 1' })).toHaveAttribute(
      'href',
      '/materials/paper-1',
    );
    expect(searches()[0]).toMatchObject({
      p_query: 'botany',
      p_university: 'uni-one',
      p_college: null,
      p_semester: 3,
      p_type: 'pyq',
      p_year: 2024,
      p_after_at: null,
    });
    const practice = screen.getByRole('link', { name: 'Paper 2' }).closest<HTMLElement>('article');
    if (!practice) throw new Error('The link is not inside a card');
    expect(within(practice).getByText(en.home.unofficial)).toBeInTheDocument();
  });

  it('waits for a pause before searching, and skips a single letter', async () => {
    const user = userEvent.setup();
    const router = open('/explore');
    await screen.findByRole('link', { name: 'Paper 1' });
    const box = screen.getByRole('searchbox');
    await user.type(box, 'b');
    await new Promise((resolve) => setTimeout(resolve, 450));
    expect(searches()).toHaveLength(1);
    await user.type(box, 'otany');
    await waitFor(() => expect(router.state.location.search).toBe('?q=botany'));
    await waitFor(() => expect(searches().map((args) => args.p_query)).toEqual([null, 'botany']));
  });

  it('changes a filter from the panel and clears it again', async () => {
    const user = userEvent.setup();
    const router = open('/explore?q=botany');
    await user.click(await screen.findByRole('button', { name: en.catalogue.filters }));
    await choose(screen.getByRole('combobox', { name: en.onboarding.semester }), 'Semester 4');
    expect(router.state.location.search).toBe('?q=botany&semester=4');
    await user.click(screen.getByRole('button', { name: en.catalogue.clear }));
    expect(router.state.location.search).toBe('?q=botany');
  });

  it('loads the next page from the last row, without repeats', async () => {
    all = Array.from({ length: 25 }, (_, index) => card(index + 1));
    const user = userEvent.setup();
    open('/explore');
    await user.click(await screen.findByRole('button', { name: en.catalogue.showMore }));
    await screen.findByRole('link', { name: 'Paper 25' });
    expect(screen.getAllByRole('article')).toHaveLength(25);
    // The timestamp must keep its microseconds, or rows would be skipped.
    expect(searches()[1]).toMatchObject({
      p_after_id: 'id-20',
      p_after_at: '2026-01-01 00:00:40.123456+00',
    });
    expect(screen.queryByRole('button', { name: en.catalogue.showMore })).not.toBeInTheDocument();
  });

  it('tells an empty catalogue apart from a search with no matches', async () => {
    all = [];
    open('/explore');
    expect(await screen.findByText(en.pages.exploreEmpty.title)).toBeInTheDocument();
    open('/explore?q=zzz');
    expect(await screen.findByText(en.catalogue.noMatchTitle)).toBeInTheDocument();
  });

  it('offers a retry when loading fails, without the server text', async () => {
    fails = true;
    open('/materials/paper-1');
    // The first automatic retries have to run out before the message shows.
    expect(
      await screen.findByText(en.catalogue.failedTitle, undefined, { timeout: 9000 }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/RAW SERVER/)).not.toBeInTheDocument();
  }, 12_000);
});

describe('material page', () => {
  it('shows the details and says the source is not confirmed', async () => {
    open('/materials/paper-1');
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Paper 1');
    expect(screen.getByText('BOT-301')).toBeInTheDocument();
    expect(screen.getByText('4 pages, 1.5 MB')).toBeInTheDocument();
    expect(screen.getByText(en.catalogue.sourceUnchecked)).toBeInTheDocument();
    expect(document.title).toContain('Paper 1');
  });

  it('carries the disclaimer on practice papers', async () => {
    material = detail({ material_type: 'mock_test', provenance_status: 'team_created' });
    open('/materials/paper-1');
    expect(await screen.findByText(en.catalogue.practiceNote)).toBeInTheDocument();
  });

  it('says so when the material is gone', async () => {
    material = null;
    open('/materials/removed');
    expect(await screen.findByText(en.catalogue.goneTitle)).toBeInTheDocument();
  });
});

it('lists a university’s own material on its page', async () => {
  open('/universities/uni-one');
  expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Uni One');
  await screen.findByRole('link', { name: 'Paper 1' });
  expect(searches()[0]).toMatchObject({ p_university: 'uni-one', p_college: null });
});

describe('filters in the address', () => {
  it('ignores values that make no sense', () => {
    const filters = readFilters(
      new URLSearchParams('semester=11&type=essay&year=3&college=A%20B&university=../x&q=%20hi%20'),
    );
    expect(writeFilters(filters).toString()).toBe('q=hi');
  });
});
