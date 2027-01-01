import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as authApi from '@/features/auth/api';
import { en } from '@/i18n/en';
import { studentAccount } from '@/test/fakes';
import { Providers } from './Providers';
import { routes } from './routes';

const calls = vi.hoisted(() => ({ rpc: vi.fn(), setPublic: vi.fn() }));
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
  setProfilePublic: calls.setPublic,
}));
vi.mock('@/features/auth/secondStep', () => ({
  useSecondStep: () => ({ data: { status: 'done' } }),
}));
vi.mock('@/lib/supabase', () => {
  const builder = {
    select: () => builder,
    eq: () => builder,
    order: () => builder,
    then: (resolve: (value: object) => void) => resolve({ data: [], error: null }),
  };
  const client = { rpc: calls.rpc, from: () => builder };
  return { supabase: client, requireSupabase: () => client, fileServiceUrl: undefined };
});

const id = '11111111-1111-4111-8111-111111111111';
const bilal = {
  id,
  display_name: 'Bilal',
  account_type: 'teacher',
  is_verified: true,
  university_name: 'Uni One',
  following: false,
};
const profile = {
  ...bilal,
  bio: 'Teaches botany',
  is_public: true,
  followers: 3,
  following_count: 0,
  published: 1,
  badges: [{ code: 'first_contribution', threshold: 1, awarded_at: '2026-01-01T00:00:00Z' }],
};
const material = {
  id: 'mat-1',
  slug: 'paper-1',
  title: 'Paper 1',
  description: null,
  material_type: 'notes',
  semester: 1,
  exam_year: null,
  exam_session: null,
  course_type: null,
  paper_code: null,
  language_code: null,
  provenance_status: 'unverified',
  file_size_bytes: 1000,
  page_count: null,
  published_at: '2026-01-01T00:00:00Z',
  subject_name: 'Botany',
  subject_slug: 'botany',
  college_name: null,
  college_slug: null,
  university_name: 'Uni One',
  university_slug: 'uni-one',
  uploader_id: id,
  uploader_display: 'Bilal',
  download_count: 0,
  cursor_at: '2026-01-01T00:00:00Z',
};
const notification = {
  id: 'n-1',
  type: 'material_shared',
  actor_id: id,
  actor_name: 'Bilal',
  material_slug: 'paper-1',
  material_title: 'Paper 1',
  request_title: null,
  badge_code: null,
  text_en: null,
  text_ur: null,
  unread: true,
  created_at: '2026-01-02T00:00:00Z',
};
let data: Record<string, unknown>;

beforeEach(() => {
  account = studentAccount;
  signedIn = true;
  localStorage.clear();
  data = {
    check_in: 0,
    person_profile: profile,
    people_materials: [material],
    my_people: [],
    find_people: [bilal],
    material_by_slug: material,
    is_saved: false,
    my_reaction: { liked: false, like_count: 4, own: false },
    set_liked: { liked: true, like_count: 5, own: false },
    set_following: true,
    set_blocked: true,
    share_material: 1,
    my_notifications: [notification],
  };
  calls.setPublic.mockReset().mockResolvedValue(undefined);
  calls.rpc.mockReset().mockImplementation((name: string) => {
    const reply = data[name] ?? null;
    return Promise.resolve(
      reply instanceof Error ? { data: null, error: reply } : { data: reply, error: null },
    );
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
const called = (name: string) => calls.rpc.mock.calls.filter(([fn]) => fn === name);

describe('a person', () => {
  it('shows what they published and earned, and can be followed', async () => {
    open(`/people/${id}`);
    expect(await screen.findByText('Teaches botany')).toBeInTheDocument();
    expect(screen.getByText(en.badges.names.first_contribution)).toBeInTheDocument();
    expect(screen.getByText(en.people.verified)).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Paper 1' })).toBeInTheDocument();
    data.person_profile = { ...profile, following: true, followers: 4 };
    await userEvent.click(await button('Follow Bilal'));
    expect(await button('Unfollow Bilal')).toBeInTheDocument();
    expect(calls.rpc).toHaveBeenCalledWith('set_following', { p_user: id, p_following: true });
  });

  it('is blocked only after an explanation', async () => {
    const router = open(`/people/${id}`);
    await userEvent.click(await button(en.people.block));
    expect(called('set_blocked')).toEqual([]);
    expect(screen.getByText(/is not told/)).toBeInTheDocument();
    // As on the server: from now on this person has no page.
    data.person_profile = null;
    await userEvent.click(await button(en.people.block));
    await waitFor(() => expect(router.state.location.search).toBe('?view=blocked'));
  });

  it('looks the same when private, gone or mistyped', async () => {
    data.person_profile = null;
    open(`/people/${id}`);
    expect(await screen.findByText(en.people.goneTitle)).toBeInTheDocument();
    open('/people/nonsense');
    await waitFor(() => expect(screen.getAllByText(en.people.goneTitle)).toHaveLength(2));
    expect(called('person_profile')).toHaveLength(1);
  });

  it('is found by name after a pause in typing', async () => {
    open('/following?view=find');
    await userEvent.type(await screen.findByRole('searchbox'), 'bilal');
    expect(await screen.findByRole('link', { name: /Bilal/ })).toHaveAttribute(
      'href',
      `/people/${id}`,
    );
    expect(called('find_people')).toEqual([['find_people', { p_query: 'bilal' }]]);
  });
});

it('keeps profiles private until the person ticks the box', async () => {
  open('/profile');
  const box = await screen.findByRole('checkbox', { name: en.people.makePublic });
  expect(box).not.toBeChecked();
  account = { ...studentAccount, is_public: true };
  await userEvent.click(box);
  expect(calls.setPublic).toHaveBeenCalledWith(account.id, true);
  await waitFor(() => expect(box).toBeChecked());
});

describe('like and share', () => {
  it('counts a like at once and goes back if it is refused', async () => {
    open('/materials/paper-1');
    const like = await button(/^Like/);
    await userEvent.click(like);
    await waitFor(() => expect(like).toHaveTextContent('5'));
    expect(like).toHaveAttribute('aria-pressed', 'true');
    data.set_liked = new Error('nope');
    await userEvent.click(like);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(like).toHaveTextContent('5');
  });

  it('links to the uploader, and lets nobody like their own material', async () => {
    data.my_reaction = { liked: false, like_count: 4, own: true };
    open('/materials/paper-1');
    expect(await screen.findByText('Likes: 4')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Like/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Bilal' })).toHaveAttribute('href', `/people/${id}`);
  });

  it('sends to chosen people, with nowhere to write a message', async () => {
    data.my_people = [{ ...bilal, following: true }];
    open('/materials/paper-1');
    await userEvent.click(await button(en.reactions.share));
    const dialog = within(await screen.findByRole('dialog'));
    // The only text box holds the link, and cannot be written in.
    expect(dialog.getByRole('textbox')).toHaveAttribute('readonly');
    expect(dialog.getByRole('button', { name: 'Send (0)' })).toBeDisabled();
    await userEvent.click(await dialog.findByRole('checkbox', { name: /Bilal/ }));
    await userEvent.click(dialog.getByRole('button', { name: 'Send (1)' }));
    expect(await dialog.findByText(en.reactions.shared)).toBeInTheDocument();
    expect(calls.rpc).toHaveBeenCalledWith('share_material', {
      p_material: 'mat-1',
      p_recipients: [id],
    });
  });

  it('offers visitors only the link, and asks the server for nothing', async () => {
    signedIn = false;
    open('/materials/paper-1');
    await screen.findByRole('heading', { name: 'Paper 1' });
    await userEvent.click(await button(en.reactions.share));
    expect(screen.getByLabelText(en.reactions.linkLabel)).toBeInTheDocument();
    expect(screen.queryByText(en.reactions.memberTitle)).not.toBeInTheDocument();
    expect(called('my_reaction').length + called('check_in').length).toBe(0);
  });
});

describe('notifications', () => {
  it('show the number waiting, and are read by opening the page', async () => {
    data.check_in = 2;
    open('/feed');
    const [bell] = await screen.findAllByRole('link', { name: 'Notifications, unread: 2' });
    data.check_in = 0;
    if (bell) await userEvent.click(bell);
    expect(await screen.findByRole('link', { name: 'Bilal sent you: Paper 1' })).toHaveAttribute(
      'href',
      '/materials/paper-1',
    );
    await waitFor(() =>
      expect(calls.rpc).toHaveBeenCalledWith('mark_notifications_read', {
        p_until: notification.created_at,
      }),
    );
    await waitFor(() =>
      expect(screen.getAllByRole('link', { name: en.nav.notifications }).length).toBeGreaterThan(0),
    );
  });

  it('show an announcement in the reader’s language, or else in English', async () => {
    localStorage.setItem('arp.locale', 'en');
    data.my_notifications = [
      {
        ...notification,
        type: 'announcement',
        actor_name: null,
        material_slug: null,
        text_en: 'Exams have moved',
        text_ur: 'امتحان کی تاریخ بدل گئی',
      },
      { ...notification, id: 'n-2', type: 'announcement', text_en: 'Only English' },
    ];
    open('/notifications');
    expect(await screen.findByText('Exams have moved')).toBeInTheDocument();
    const [urdu] = screen.getAllByRole('button', { name: 'اردو' });
    if (urdu) await userEvent.click(urdu);
    expect(await screen.findByText('امتحان کی تاریخ بدل گئی')).toBeInTheDocument();
    expect(screen.getByText('Only English')).toBeInTheDocument();
    const [english] = screen.getAllByRole('button', { name: 'English' });
    if (english) await userEvent.click(english);
  });
});

it('sends an announcement only on the second press', async () => {
  account = { ...studentAccount, account_type: 'admin', student: null };
  data.admin_community = {
    announcements: [],
    badges: [{ code: 'first_contribution', threshold: 1, active: true, holders: 2 }],
  };
  open('/admin/community');
  await userEvent.type(await screen.findByLabelText(en.community.english), 'Exams have moved');
  await userEvent.click(await button(en.community.send));
  expect(called('admin_announce')).toEqual([]);
  await userEvent.click(await button(en.community.sendNow));
  expect(calls.rpc).toHaveBeenCalledWith('admin_announce', {
    p_text_en: 'Exams have moved',
    p_text_ur: null,
  });
});
