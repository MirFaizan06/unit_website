import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as authApi from '@/features/auth/api';
import type * as onboardingApi from '@/features/onboarding/api';
import { en } from '@/i18n/en';
import { ur } from '@/i18n/ur';
import { newAccount, studentAccount } from '@/test/fakes';
import { choose } from '@/test/choose';
import { Providers } from './Providers';
import { routes } from './routes';

const calls = vi.hoisted(() => ({ rpc: vi.fn(), signIn: vi.fn(), signUp: vi.fn() }));
let account: authApi.Account | null;

vi.mock('@/features/auth/api', async (original) => ({
  ...(await original<typeof authApi>()),
  isConnected: true,
  watchSession: (listener: (session: unknown) => void) => {
    listener(account ? { user: { id: account.id } } : null);
    return () => undefined;
  },
  fetchAccount: () => Promise.resolve(account),
  signIn: calls.signIn,
  signUp: calls.signUp,
}));
vi.mock('@/lib/supabase', () => {
  const lists: Record<string, unknown[]> = {
    universities: [
      { id: 'uni-1', name: 'Uni One', slug: 'uni-one', region: null },
      { id: 'uni-2', name: 'Uni Two', slug: 'uni-two', region: null },
    ],
    programmes: [
      { id: 'deg-1', name: 'BCA', university_id: null, level: 'undergraduate' },
      { id: 'deg-2', name: 'BSc', university_id: null, level: 'undergraduate' },
      { id: 'deg-4', name: 'MSc', university_id: null, level: 'postgraduate' },
      { id: 'deg-3', name: 'Only Uni Two', university_id: 'uni-2', level: null },
    ],
    subjects: [
      { id: 'sub-1', name: 'Botany', slug: 'botany' },
      { id: 'sub-2', name: 'Urdu', slug: 'urdu' },
    ],
  };
  const query = (rows: unknown[]) => {
    const builder = {
      select: () => builder,
      eq: () => builder,
      order: () => builder,
      then: (resolve: (value: object) => void) => resolve({ data: rows, error: null }),
    };
    return builder;
  };
  const client = { from: (table: string) => query(lists[table] ?? []), rpc: calls.rpc };
  return { supabase: client, requireSupabase: () => client };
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
const option = (name: string) => screen.findByRole('option', { name });

beforeEach(() => {
  account = null;
  vi.resetAllMocks();
  calls.rpc.mockImplementation((name: string, args?: Record<string, unknown>) =>
    Promise.resolve({
      data:
        name === 'colleges_for_university'
          ? [
              { id: 'col-2', name: 'SP College', slug: 'sp-college', region: null, link: 'linked' },
              {
                id: 'col-1',
                name: 'GCW Baramulla',
                slug: 'gcw-baramulla',
                region: null,
                link: 'other',
              },
            ]
          : name === 'majors_for_programme'
            ? args?.p_programme_id === 'deg-1'
              ? [{ id: 'sub-1', name: 'Botany' }]
              : [
                  { id: 'sub-1', name: 'Botany' },
                  { id: 'sub-2', name: 'Urdu' },
                ]
            : name === 'search_materials'
              ? []
              : null,
      error: null,
    }),
  );
});

describe('app shell', () => {
  it('starts in English, left to right', async () => {
    open('/');
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(en.home.title);
    expect(document.documentElement).toHaveAttribute('dir', 'ltr');
    expect(document.documentElement).toHaveAttribute('lang', 'en-IN');
  });

  it('switches to Urdu right to left, remembers it, and switches back', async () => {
    const user = userEvent.setup();
    open('/');
    await user.click(await screen.findByRole('button', { name: 'اردو' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(ur.home.title);
    expect(document.documentElement).toHaveAttribute('dir', 'rtl');
    expect(document.documentElement).toHaveAttribute('lang', 'ur-IN');
    expect(localStorage.getItem('arp.locale')).toBe('ur');

    await user.click(screen.getByRole('button', { name: 'English' }));
    expect(document.documentElement).toHaveAttribute('dir', 'ltr');
  });

  it('opens every page from the menu, which closes behind you', async () => {
    account = studentAccount;
    const user = userEvent.setup();
    const router = open('/explore');
    await screen.findByRole('link', { name: en.nav.notifications });
    await user.click(screen.getByRole('button', { name: en.nav.openMenu }));
    const menu = within(await screen.findByRole('dialog', { name: en.nav.menu }));
    expect(menu.getByRole('link', { name: en.nav.saved })).toHaveAttribute('href', '/saved');
    expect(menu.queryByRole('link', { name: en.nav.admin })).not.toBeInTheDocument();
    await user.click(menu.getByRole('link', { name: en.nav.following }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/following'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('carries a home page search to Explore', async () => {
    const user = userEvent.setup();
    const router = open('/');
    await user.type(await screen.findByRole('searchbox'), '  botany & zoology {Enter}');
    await waitFor(() => expect(router.state.location.pathname).toBe('/explore'));
    expect(new URLSearchParams(router.state.location.search).get('q')).toBe('botany & zoology');
  });

  it.each(['/feed', '/explore', '/requests', '/saved', '/following', '/profile'])(
    'marks %s as the current page',
    async (path) => {
      account = studentAccount;
      const router = open(path);
      await waitFor(() => {
        const current = screen
          .getAllByRole('link')
          .filter((link) => link.getAttribute('aria-current') === 'page');
        expect(current.length).toBeGreaterThan(0);
        for (const link of current) expect(link).toHaveAttribute('href', path);
      });
      expect(router.state.location.pathname).toBe(path);
    },
  );

  it('shows a not found page for unknown addresses', async () => {
    open('/no-such-page');
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      en.pages.notFound.title,
    );
  });
});

describe('access', () => {
  it.each(['/feed', '/requests', '/saved', '/following', '/profile', '/onboarding'])(
    'sends a visitor from %s to sign in, and remembers where they were going',
    async (path) => {
      const router = open(path);
      await waitFor(() => expect(router.state.location.pathname).toBe('/sign-in'));
      expect(new URLSearchParams(router.state.location.search).get('next')).toBe(path);
    },
  );

  it('lets a visitor open Explore', async () => {
    const router = open('/explore');
    await screen.findByRole('heading', { name: en.pages.exploreEmpty.title });
    expect(router.state.location.pathname).toBe('/explore');
  });

  it('sends a new account to onboarding, and a finished one away from it', async () => {
    account = newAccount;
    const first = open('/feed');
    await waitFor(() => expect(first.state.location.pathname).toBe('/onboarding'));
    account = studentAccount;
    const second = open('/onboarding');
    await waitFor(() => expect(second.state.location.pathname).toBe('/feed'));
  });

  it('stops a suspended account', async () => {
    account = { ...studentAccount, account_status: 'suspended' };
    open('/feed');
    expect(await screen.findByText(en.errors.suspendedTitle)).toBeInTheDocument();
  });
});

describe('sign in and sign up', () => {
  it('explains invalid entries next to the field and does not submit', async () => {
    const user = userEvent.setup();
    open('/sign-in');
    await user.type(await screen.findByLabelText(en.auth.email), 'not-an-email');
    await user.click(screen.getByRole('button', { name: en.auth.signIn }));
    expect(screen.getByLabelText(en.auth.email)).toHaveAccessibleDescription(en.forms.emailInvalid);
    expect(screen.getByLabelText(en.auth.email)).toHaveFocus();
    expect(calls.signIn).not.toHaveBeenCalled();
  });

  it('shows a plain message for a wrong password, never the server text', async () => {
    calls.signIn.mockRejectedValue({ code: 'invalid_credentials', message: 'RAW SERVER TEXT' });
    const user = userEvent.setup();
    open('/sign-in');
    await user.type(await screen.findByLabelText(en.auth.email), 'a@example.test');
    await user.type(screen.getByLabelText(en.auth.password), 'whatever');
    await user.click(screen.getByRole('button', { name: en.auth.signIn }));
    expect(await screen.findByRole('alert')).toHaveTextContent(en.errors.invalidCredentials);
    expect(screen.queryByText(/RAW SERVER/)).not.toBeInTheDocument();
  });

  it('shows the password on request, and says what a new one still needs', async () => {
    const user = userEvent.setup();
    open('/sign-up');
    const field = await screen.findByLabelText(en.auth.password);
    const eye = screen.getByRole('button', { name: en.auth.showPassword });
    expect(field).toHaveAttribute('type', 'password');
    await user.click(eye);
    expect(field).toHaveAttribute('type', 'text');
    expect(eye).toHaveAttribute('aria-pressed', 'true');
    await user.type(field, 'lowercase');
    expect(screen.getByText(en.auth.strength.weak)).toBeInTheDocument();
    await user.type(screen.getByLabelText(en.auth.name), 'Asha');
    await user.type(screen.getByLabelText(en.auth.email), 'a@example.test');
    await user.click(screen.getByRole('button', { name: en.auth.signUp }));
    expect(field).toHaveAccessibleDescription(expect.stringContaining(en.forms.passwordRules));
    expect(calls.signUp).not.toHaveBeenCalled();
    await user.type(field, 'Chinar7!');
    expect(screen.getByText(en.auth.strength.strong)).toBeInTheDocument();
  });

  it('asks for email confirmation after sign up', async () => {
    calls.signUp.mockResolvedValue(false);
    const user = userEvent.setup();
    open('/sign-up');
    await user.type(await screen.findByLabelText(en.auth.name), 'Asha');
    await user.type(screen.getByLabelText(en.auth.email), 'a@example.test');
    await user.type(screen.getByLabelText(en.auth.password), 'Long-enough-1');
    await user.click(screen.getByRole('button', { name: en.auth.signUp }));
    expect(await screen.findByText(en.auth.checkEmail)).toBeInTheDocument();
    expect(calls.signUp).toHaveBeenCalledWith('Asha', 'a@example.test', 'Long-enough-1');
  });
});

describe('student onboarding', () => {
  async function start() {
    account = newAccount;
    const user = userEvent.setup();
    open('/onboarding');
    await user.click(await screen.findByRole('radio', { name: /I am a student/ }));
    return user;
  }
  const saved = () =>
    calls.rpc.mock.calls.find(([name]) => name === 'save_student_profile')?.[1] as
      Parameters<typeof onboardingApi.saveStudentProfile>[0] | undefined;

  it('links colleges to the university and groups the rest separately', async () => {
    const user = await start();
    expect(screen.getByRole('combobox', { name: en.place.college })).toBeDisabled();
    await user.click(screen.getByRole('combobox', { name: en.place.university }));
    await user.click(await option('Uni One'));
    expect(calls.rpc).toHaveBeenCalledWith('colleges_for_university', { p_university_id: 'uni-1' });
    await user.click(screen.getByRole('combobox', { name: en.place.college }));
    const linked = await screen.findByRole('group', { name: en.place.linked });
    expect(
      within(linked)
        .getAllByRole('option')
        .map((item) => item.textContent),
    ).toEqual(['SP College']);
    const other = screen.getByRole('group', { name: en.place.other });
    expect(within(other).getByRole('option')).toHaveTextContent('GCW Baramulla');
  });

  it('saves a typed college with the right subjects for the semester', async () => {
    const user = await start();
    await user.click(screen.getByRole('combobox', { name: en.place.university }));
    await user.click(await option('Uni Two'));
    await user.click(screen.getByRole('combobox', { name: en.place.college }));
    await user.type(await screen.findByPlaceholderText(en.place.searchCollege), 'My Own College');
    await user.click(await option('Use “My Own College”'));

    const semester = screen.getByRole('combobox', { name: en.onboarding.semester });
    await choose(semester, 'Semester 1');
    await user.click(screen.getByRole('combobox', { name: en.slots.VAC1 }));
    await user.click(await option('Botany'));
    await choose(semester, 'Semester 4');
    expect(screen.queryByRole('combobox', { name: en.slots.VAC1 })).not.toBeInTheDocument();
    expect(screen.getByText(en.onboarding.papersLater)).toBeInTheDocument();

    const stream = screen.getByRole('combobox', { name: en.onboarding.stream });
    const major = screen.getByRole('combobox', { name: en.onboarding.major });
    expect(major).toBeDisabled();
    await user.click(stream);
    expect(await option('Only Uni Two')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    // A master's course has no minor, VAC and so on to fill in.
    await choose(stream, 'MSc');
    expect(screen.queryByRole('combobox', { name: en.slots.MINOR })).not.toBeInTheDocument();
    await choose(stream, 'BSc');
    await waitFor(() => expect(major).toBeEnabled());
    // The one-major stream decides by itself, and its major is then no longer offered as minor.
    await choose(stream, 'BCA');
    await waitFor(() => expect(major).toHaveTextContent('Botany'));
    expect(major).toBeDisabled();
    await user.click(screen.getByRole('combobox', { name: en.slots.MINOR }));
    expect(screen.queryByRole('option', { name: 'Botany' })).not.toBeInTheDocument();
    await user.click(await option('Urdu'));

    const finish = screen.getByRole('button', { name: en.onboarding.finish });
    await user.click(finish);
    expect(screen.getByText(en.onboarding.termsRequired)).toBeInTheDocument();
    expect(saved()).toBeUndefined();

    await user.click(screen.getByRole('checkbox', { name: en.onboarding.terms }));
    await user.click(finish);
    await waitFor(() =>
      expect(saved()).toEqual({
        p_university_id: 'uni-2',
        p_semester: 4,
        p_college_id: null,
        p_college_other: 'My Own College',
        p_programme_id: 'deg-1',
        p_slots: { MINOR: 'sub-2' },
        p_accept_terms: true,
        p_major_subject_id: 'sub-1',
      }),
    );
  });
});

describe('helpers', () => {
  it('does not call a guessable password strong', async () => {
    const { passwordStrength } = await import('@/features/auth/password');
    expect(passwordStrength('short')).toBe(0);
    expect(passwordStrength('Password123')).toBe(0);
    expect(passwordStrength('Aa1aaaaaaaaaaaaa')).toBeLessThan(3);
    expect(passwordStrength('Tulip7garden')).toBe(2);
    expect(passwordStrength('Dal-lake 7 shikaras')).toBe(3);
  });

  it('finds colleges by short or full name', async () => {
    const { matchesSearch } = await import('@/features/taxonomy/search');
    expect(matchesSearch('GCW Baramulla', 'women baramulla')).toBe(true);
    expect(matchesSearch('Government College for Women, Parade Ground, Jammu', 'gcw parade')).toBe(
      true,
    );
    expect(matchesSearch('GDC Bemina', 'gcw')).toBe(false);
  });

  it('only returns to addresses inside the app after sign in', async () => {
    const { safeNext } = await import('@/features/auth/redirect');
    expect(safeNext('/saved?x=1')).toBe('/saved?x=1');
    for (const bad of [
      null,
      '',
      'https://evil.test',
      '//evil.test',
      '/\\evil.test',
      '/.//evil.test',
      '//',
    ]) {
      expect(safeNext(bad)).toBe('/feed');
    }
  });
});
