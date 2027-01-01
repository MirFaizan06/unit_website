import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as authApi from '@/features/auth/api';
import { legalPages } from '@/features/legal/LegalLinks';
import { legalTexts } from '@/features/legal/texts';
import { en } from '@/i18n/en';
import { endUnknownSession } from '@/features/auth/api';
import { errorKey } from '@/features/auth/errors';
import { studentAccount } from '@/test/fakes';
import { Providers } from './Providers';
import { routes } from './routes';

const server = vi.hoisted(() => ({
  rpc: vi.fn(),
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
  getUser: vi.fn(),
  enroll: vi.fn(),
  unenroll: vi.fn(),
  challengeAndVerify: vi.fn(),
  level: 'aal1',
  factors: [] as { id: string; status: string }[],
}));
let account: authApi.Account;
vi.mock('@/features/auth/api', async (original) => ({
  ...(await original<typeof authApi>()),
  isConnected: true,
  watchSession: (listener: (session: unknown) => void) => {
    listener({ user: { id: account.id } });
    return () => undefined;
  },
  fetchAccount: () => Promise.resolve(account),
}));
vi.mock('@/lib/supabase', () => {
  const builder = {
    select: () => builder,
    eq: () => builder,
    order: () => builder,
    then: (resolve: (value: object) => void) => resolve({ data: [], error: null }),
  };
  const ok = (data: unknown) => Promise.resolve({ data, error: null });
  const client = {
    rpc: server.rpc,
    from: () => builder,
    auth: {
      getSession: () => ok({ session: { user: { email: 'asha@example.test' } } }),
      signInWithPassword: server.signInWithPassword,
      signOut: server.signOut,
      getUser: server.getUser,
      mfa: {
        getAuthenticatorAssuranceLevel: () => ok({ currentLevel: server.level }),
        listFactors: () =>
          ok({
            all: server.factors,
            totp: server.factors.filter((factor) => factor.status === 'verified'),
          }),
        enroll: server.enroll,
        unenroll: server.unenroll,
        challengeAndVerify: server.challengeAndVerify,
      },
    },
  };
  return { supabase: client, requireSupabase: () => client, fileServiceUrl: undefined };
});

const overview = {
  pending_review: 0,
  institutions_waiting: 0,
  applications: 0,
  reports: 0,
  published: 7,
  contributors: 0,
  storage_bytes: 0,
};
beforeEach(() => {
  localStorage.clear();
  account = studentAccount;
  server.level = 'aal1';
  server.factors = [];
  server.rpc.mockReset().mockImplementation((name: string) =>
    Promise.resolve({
      data: { admin_overview: overview, admin_audit: [], check_in: 0 }[name] ?? null,
      error: null,
    }),
  );
  for (const fn of [server.signInWithPassword, server.signOut, server.unenroll]) {
    fn.mockReset().mockResolvedValue({ error: null });
  }
  server.enroll.mockReset().mockResolvedValue({
    data: { id: 'new', totp: { qr_code: 'data:image/svg+xml,x', secret: 'ABC123' } },
    error: null,
  });
  server.challengeAndVerify.mockReset().mockImplementation(() => {
    server.level = 'aal2';
    return Promise.resolve({ error: null });
  });
});
function open(path: string) {
  render(
    <Providers>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />
    </Providers>,
  );
}
const called = (name: string) => server.rpc.mock.calls.filter(([fn]) => fn === name).length;

describe('two-step sign-in for admins', () => {
  beforeEach(() => {
    account = { ...studentAccount, account_type: 'admin', student: null };
  });

  it('is set up once, clearing a setup that was left half done', async () => {
    server.factors = [{ id: 'old', status: 'unverified' }];
    open('/admin');
    await userEvent.click(await screen.findByRole('button', { name: en.secondStep.begin }));
    expect(server.unenroll).toHaveBeenCalledWith({ factorId: 'old' });
    expect(await screen.findByText('ABC123')).toBeInTheDocument();
    expect(called('admin_overview')).toBe(0);

    const code = screen.getByLabelText(en.secondStep.code);
    await userEvent.type(code, '12 34');
    await userEvent.click(screen.getByRole('button', { name: en.secondStep.confirm }));
    expect(await screen.findByText(en.forms.codeInvalid)).toBeInTheDocument();
    await userEvent.type(code, ' 56');
    await userEvent.click(screen.getByRole('button', { name: en.secondStep.confirm }));
    expect(await screen.findByText(en.admin.counts.pending_review)).toBeInTheDocument();
    expect(server.challengeAndVerify).toHaveBeenCalledWith({ factorId: 'new', code: '123456' });
  });

  it('asks only for the code afterwards, and explains a wrong one', async () => {
    server.factors = [{ id: 'app', status: 'verified' }];
    server.challengeAndVerify.mockResolvedValue({ error: { code: 'mfa_verification_failed' } });
    open('/admin/people');
    await userEvent.type(await screen.findByLabelText(en.secondStep.code), '000000');
    await userEvent.click(screen.getByRole('button', { name: en.secondStep.confirm }));
    expect(await screen.findByText(en.errors.wrongCode)).toBeInTheDocument();
    expect(called('admin_users')).toBe(0);
  });
});

describe('deleting an account', () => {
  const start = async () => {
    open('/profile');
    await userEvent.click(await screen.findByRole('button', { name: en.deleteAccount.title }));
  };

  it('needs a second step and the right password', async () => {
    server.signInWithPassword.mockResolvedValue({ error: { code: 'invalid_credentials' } });
    await start();
    expect(screen.getByText(en.deleteAccount.explain)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(en.auth.password), 'wrong');
    await userEvent.click(screen.getByRole('button', { name: en.deleteAccount.confirm }));
    expect(await screen.findByText(en.deleteAccount.wrongPassword)).toBeInTheDocument();
    expect(called('delete_my_account')).toBe(0);
  });

  it('signs out once the account is gone', async () => {
    await start();
    await userEvent.type(screen.getByLabelText(en.auth.password), 'right');
    await userEvent.click(screen.getByRole('button', { name: en.deleteAccount.confirm }));
    await waitFor(() => expect(server.signOut).toHaveBeenCalled());
    expect(called('delete_my_account')).toBe(1);
  });

  it('is possible while suspended', async () => {
    account = { ...studentAccount, account_status: 'suspended' };
    open('/profile');
    expect(await screen.findByRole('button', { name: en.deleteAccount.title })).toBeInTheDocument();
  });
});

describe('the privacy, terms and guidelines pages', () => {
  it.each(legalPages)('shows %s, with its parts and a way to complain', async (page) => {
    open(`/${page}`);
    expect(
      await screen.findByRole('heading', { level: 1, name: en.legal[page] }),
    ).toBeInTheDocument();
    expect(screen.getByText(en.legal.onThisPage)).toBeInTheDocument();
    expect(screen.getByText(en.legal.contactMissing)).toBeInTheDocument();
  });

  it('says the same number of things in both languages', () => {
    const shape = (locale: 'en' | 'ur') =>
      legalPages.map((page) => legalTexts[locale][page].sections.map((s) => s.points.length));
    expect(shape('ur')).toEqual(shape('en'));
  });
});

describe('a sign-in the server no longer knows', () => {
  beforeEach(() => server.signOut.mockResolvedValue({ error: null }));

  it('is ended here', async () => {
    server.getUser.mockResolvedValue({ error: { status: 403 } });
    expect(await endUnknownSession()).toBe(true);
    expect(server.signOut).toHaveBeenCalled();
  });

  it('is kept when there is no clear answer', async () => {
    server.signOut.mockClear();
    server.getUser.mockResolvedValue({ error: { status: 0 } });
    expect(await endUnknownSession()).toBe(false);
    server.getUser.mockResolvedValue({ error: null });
    expect(await endUnknownSession()).toBe(false);
    expect(server.signOut).not.toHaveBeenCalled();
  });
});

it('tells a missing connection apart from other failures', () => {
  expect(errorKey(new TypeError('Failed to fetch'))).toBe('errors.offline');
  expect(errorKey({ message: 'RAW SERVER TEXT' })).toBe('errors.generic');
});
