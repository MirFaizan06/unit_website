import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as authApi from '@/features/auth/api';
import { materialSlug } from '@/features/requests/api';
import { en } from '@/i18n/en';
import { studentAccount } from '@/test/fakes';
import { choose } from '@/test/choose';
import { Providers } from './Providers';
import { routes } from './routes';

const rpc = vi.hoisted(() => vi.fn());
let account: authApi.Account;
let signedIn: boolean;
vi.mock('@/features/auth/api', async (original) => ({
  ...(await original<typeof authApi>()),
  isConnected: true,
  watchSession: (listener: (session: unknown) => void) => {
    listener(signedIn ? { user: { id: account.id } } : null);
    return () => undefined;
  },
  fetchAccount: () => Promise.resolve(account),
}));
vi.mock('@/features/auth/secondStep', () => ({
  useSecondStep: () => ({ data: { status: 'done' } }),
}));
vi.mock('@/lib/supabase', () => {
  const lists: Record<string, unknown[]> = {
    universities: [{ id: 'uni-1', name: 'Uni One', slug: 'uni-one', region: null }],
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
  const client = { rpc, from: (table: string) => query(lists[table] ?? []) };
  return { supabase: client, requireSupabase: () => client, fileServiceUrl: undefined };
});

const card = (number: number) => ({
  id: `mat-${number}`,
  slug: `paper-${number}`,
  title: `Paper ${number}`,
  material_type: 'pyq',
  semester: 1,
  exam_year: 2024,
  exam_session: null,
  subject_name: 'Botany',
  college_name: null,
  university_name: 'Uni One',
  uploader_display: 'Platform team',
  download_count: 0,
  cursor_at: '2026-01-01T00:00:00Z',
  score: 90 - number,
  reasons: ['subject', 'college'],
  as_of: '2026-01-02T00:00:00Z',
  description: null,
  page_count: 4,
  like_count: 3,
  liked: false,
  saved: false,
  uploader_id: null,
  uploader_verified: false,
});
const request = {
  id: 'req-1',
  title: 'Unit 3 paper',
  material_type: 'pyq',
  status: 'open',
  subject_name: 'Botany',
  college_name: 'GCW Baramulla',
  university_name: 'Uni One',
  semester: 1,
  exam_year: null,
  details: null,
  mine: false,
  resolution_note: null,
  material_slug: null,
  material_title: null,
  cursor_at: '2026-01-01T00:00:00Z',
};
type Reply = unknown | ((args: Record<string, unknown>) => unknown);
let data: Record<string, Reply>;

beforeEach(() => {
  account = studentAccount;
  signedIn = true;
  data = {
    my_feed: [card(1)],
    my_library: [],
    search_materials: [card(9)],
    list_requests: [request],
    request_suggestions: { materials: [], requests: [] },
    colleges_for_university: [
      { id: 'col-1', name: 'GCW Baramulla', slug: 'gcw', region: null, link: 'linked' },
    ],
    is_saved: false,
    set_saved: true,
    material_by_slug: {
      ...card(1),
      description: null,
      course_type: null,
      paper_code: null,
      language_code: null,
      provenance_status: 'unverified',
      file_size_bytes: 1000,
      page_count: null,
      published_at: '2026-01-01T00:00:00Z',
      subject_slug: 'botany',
      college_slug: null,
      university_slug: 'uni-one',
      uploader_id: null,
    },
  };
  rpc.mockReset().mockImplementation((name: string, args: Record<string, unknown> = {}) => {
    const reply = data[name] ?? null;
    if (reply instanceof Error) return Promise.resolve({ data: null, error: reply });
    return Promise.resolve({
      data: typeof reply === 'function' ? (reply as (a: object) => unknown)(args) : reply,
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
const button = (name: string | RegExp) => screen.findByRole('button', { name });

describe('feed', () => {
  it('says why each item is there, and works without a quote', async () => {
    open('/feed');
    expect(await screen.findByText('Paper 1')).toBeInTheDocument();
    expect(
      screen.getByText(`${en.feed.reasons.subject} · ${en.feed.reasons.college}`),
    ).toBeInTheDocument();
    expect(screen.queryByRole('figure')).not.toBeInTheDocument();
  });

  it('shows the quote of the day', async () => {
    data.quote_of_the_day = { text: 'A test line', attribution: null };
    open('/feed');
    expect(await screen.findByText('A test line')).toBeInTheDocument();
  });

  it('continues from the last item, with the time of the first page', async () => {
    data.my_feed = (args: Record<string, unknown>) =>
      args.p_after_id ? [card(21)] : Array.from({ length: 20 }, (_, index) => card(index + 1));
    open('/feed');
    await userEvent.click(await button(en.catalogue.showMore));
    expect(await screen.findByText('Paper 21')).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith(
      'my_feed',
      expect.objectContaining({
        p_as_of: '2026-01-02T00:00:00Z',
        p_after_score: 70,
        p_after_id: 'mat-20',
      }),
    );
  });

  it('removes what is not wanted and can bring it back', async () => {
    data.dismiss_material = () => {
      data.my_feed = [];
      return null;
    };
    open('/feed');
    await userEvent.click(await button('Not for me: Paper 1'));
    expect(await screen.findByText(en.pages.feedEmpty.title)).toBeInTheDocument();
    await userEvent.click(await button(en.feed.reset));
    expect(rpc).toHaveBeenCalledWith('reset_feed', {});
  });

  it('switches to the latest material through the address', async () => {
    const router = open('/feed');
    await userEvent.click(await screen.findByRole('link', { name: en.feed.latest }));
    expect(router.state.location.search).toBe('?view=latest');
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('my_feed', expect.objectContaining({ p_latest: true })),
    );
  });

  it('can show only past papers, and keeps that when the view changes', async () => {
    data.my_feed = ({ p_type }: Record<string, unknown>) => (p_type ? [] : [card(1)]);
    const router = open('/feed');
    await screen.findByText('Paper 1');
    await userEvent.click(await button(en.feed.types.pyq));
    expect(await screen.findByText(en.pages.filteredEmpty.title)).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith('my_feed', expect.objectContaining({ p_type: 'pyq' }));
    await userEvent.click(screen.getByRole('link', { name: en.feed.latest }));
    expect(router.state.location.search).toBe('?view=latest&type=pyq');
    await userEvent.click(await button(en.feed.showAll));
    expect(await screen.findByText('Paper 1')).toBeInTheDocument();
  });

  it('has likes, saving and a link to share on every post, without asking for each', async () => {
    open('/feed');
    await screen.findByText('Paper 1');
    expect(await button(/^Like/)).toHaveAttribute('aria-pressed', 'false');
    expect(await button(en.feed.save)).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalledWith('my_reaction', expect.anything());
    await userEvent.click(await button(en.reactions.share));
    expect(screen.getByLabelText(en.reactions.linkLabel)).toHaveValue(
      'http://localhost:5173/materials/paper-1',
    );
    const whatsapp = new URL(
      screen.getByRole('link', { name: 'WhatsApp' }).getAttribute('href') ?? '',
    );
    expect(whatsapp.searchParams.get('text')).toBe(
      'Paper 1\nhttp://localhost:5173/materials/paper-1',
    );
  });

  it('tells a waiting teacher about the approval', async () => {
    account = {
      ...studentAccount,
      account_type: 'teacher',
      student: null,
      teacher: {
        activation_status: 'pending_activation',
        verification_status: 'not_verified',
        bio: null,
        places: [],
      },
    };
    open('/feed');
    expect(await screen.findByText(en.profile.teacherPending)).toBeInTheDocument();
  });
});

describe('saving', () => {
  it('shows the change at once and takes it back when refused', async () => {
    open('/materials/paper-1');
    await userEvent.click(await button(en.feed.save));
    expect(await button(en.feed.saved)).toHaveAttribute('aria-pressed', 'true');
    data.set_saved = new Error('nope');
    await userEvent.click(await button(en.feed.saved));
    expect(await screen.findByRole('alert')).toHaveTextContent(en.errors.generic);
    expect(await button(en.feed.saved)).toBeInTheDocument();
  });

  it('is not offered to visitors', async () => {
    signedIn = false;
    open('/materials/paper-1');
    await screen.findByRole('heading', { name: 'Paper 1' });
    expect(screen.queryByRole('button', { name: en.feed.save })).not.toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalledWith('is_saved', expect.anything());
    expect(screen.getByRole('button', { name: en.reactions.share })).toBeInTheDocument();
  });

  it('lists saved and downloaded material', async () => {
    data.my_library = ({ p_kind }: Record<string, unknown>) =>
      p_kind === 'downloaded' ? [card(4)] : [];
    open('/saved');
    expect(await screen.findByText(en.pages.savedEmpty.title)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: en.feed.downloaded }));
    expect(await screen.findByText('Paper 4')).toBeInTheDocument();
  });
});

describe('requests', () => {
  it('starts from the student’s own course and points out what exists', async () => {
    data.request_suggestions = {
      materials: [{ slug: 'paper-7', title: 'Paper 7', material_type: 'pyq' }],
      requests: [],
    };
    open('/requests');
    await userEvent.click(await button(en.requests.new));
    await userEvent.click(await button(en.requests.send));
    expect(await screen.findByText(en.forms.fixErrors)).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalledWith('create_request', expect.anything());

    await choose(screen.getByLabelText(en.catalogue.type), en.types.pyq);
    await userEvent.click(screen.getByRole('combobox', { name: en.catalogue.subject }));
    await userEvent.click(await screen.findByRole('option', { name: 'Botany' }));
    expect(await screen.findByRole('link', { name: 'Paper 7' })).toHaveAttribute(
      'href',
      '/materials/paper-7',
    );
    await userEvent.type(screen.getByLabelText(en.requests.title), 'Unit 3 paper');
    await userEvent.click(await button(en.requests.send));
    expect(await screen.findByText(en.requests.sent)).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith('create_request', {
      p_details: {
        title: 'Unit 3 paper',
        material_type: 'pyq',
        university_id: 'uni-1',
        college_id: 'col-1',
        college_other: null,
        subject_id: 'sub-1',
        semester: 1,
        exam_year: null,
        details: '',
      },
    });
  });

  it('gives other people no buttons', async () => {
    open('/requests');
    await screen.findByText('Unit 3 paper');
    expect(screen.queryByRole('button', { name: en.requests.answer })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: en.requests.reject })).not.toBeInTheDocument();
  });

  it('lets an admin answer with a pasted link', async () => {
    account = { ...studentAccount, account_type: 'admin', student: null };
    open('/requests');
    await userEvent.click(await button(en.requests.answer));
    await userEvent.type(
      screen.getByLabelText(en.requests.answerLink),
      'https://site.test/materials/paper-7?x=1',
    );
    await userEvent.click(await button(en.requests.answer));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith(
        'resolve_request',
        expect.objectContaining({ p_status: 'fulfilled', p_material_slug: 'paper-7' }),
      ),
    );
  });

  it('reads only real material addresses', () => {
    expect(materialSlug(' paper-7 ')).toBe('paper-7');
    expect(materialSlug('https://site.test/explore')).toBeNull();
    expect(materialSlug('some words')).toBeNull();
  });
});
