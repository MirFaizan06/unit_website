import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as authApi from '@/features/auth/api';
import { en } from '@/i18n/en';
import { choose } from '@/test/choose';
import { institutionAccount, newAccount, studentAccount } from '@/test/fakes';
import { Providers } from './Providers';
import { routes } from './routes';

const calls = vi.hoisted(() => ({ rpc: vi.fn(), signUp: vi.fn() }));
let account: authApi.Account | null;
let data: Record<string, unknown>;
vi.mock('@/features/auth/api', async (original) => ({
  ...(await original<typeof authApi>()),
  isConnected: true,
  watchSession: (listener: (session: unknown) => void) => {
    listener(account ? { user: { id: account.id } } : null);
    return () => undefined;
  },
  fetchAccount: () => Promise.resolve(account),
  signUp: calls.signUp,
}));
vi.mock('@/features/auth/secondStep', () => ({
  useSecondStep: () => ({ data: { status: 'done' } }),
}));
vi.mock('@/lib/supabase', () => {
  const lists: Record<string, unknown[]> = {
    universities: [
      { id: 'uni-1', name: 'Uni One', slug: 'uni-one', status: 'active' },
      { id: 'uni-2', name: 'Uni Two', slug: 'uni-two', status: 'active' },
    ],
    subjects: [{ id: 'sub-1', name: 'Botany', slug: 'botany' }],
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
  return { supabase: client, requireSupabase: () => client, fileServiceUrl: undefined };
});

const text = en.institutions;
const registration = institutionAccount.institution as authApi.Institution;
const button = (name: string) => screen.findByRole('button', { name });
function open(path: string) {
  render(
    <Providers>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />
    </Providers>,
  );
}

beforeEach(() => {
  account = null;
  data = {};
  calls.signUp.mockReset().mockResolvedValue(false);
  calls.rpc
    .mockReset()
    .mockImplementation((name: string) =>
      Promise.resolve({ data: data[name] ?? null, error: null }),
    );
});

describe('home page', () => {
  it('lists the institutions, marks members and leads to the registration', async () => {
    data.home_institutions = {
      shown: true,
      universities: [{ name: 'Uni One', slug: 'uni-one', member: true }],
      colleges: Array.from({ length: 7 }, (_, index) => ({
        name: `College ${index + 1}`,
        slug: `college-${index + 1}`,
        member: false,
      })),
    };
    open('/');
    const name = await screen.findByRole('link', { name: 'Uni One' });
    expect(name).toHaveAttribute('href', '/universities/uni-one');
    const first = name.closest('li');
    expect(within(first as HTMLElement).getByText(text.member)).toBeInTheDocument();
    expect(screen.queryByText('College 7')).not.toBeInTheDocument();
    await userEvent.click(await button('Show all 7'));
    expect(screen.getByText('College 7')).toBeInTheDocument();
    // Once below the hero and once at the foot of every page.
    for (const link of screen.getAllByRole('link', { name: text.join })) {
      expect(link).toHaveAttribute('href', '/institutions');
    }
  });

  it('keeps the invitation when the admin hides the list', async () => {
    data.home_institutions = {
      shown: false,
      universities: [{ name: 'Uni One', slug: 'uni-one', member: false }],
      colleges: [],
    };
    open('/');
    expect(await screen.findByText(text.ctaTitle)).toBeInTheDocument();
    expect(screen.queryByText(text.listTitle)).not.toBeInTheDocument();
  });

  it('names no university anywhere while there is no material', async () => {
    data.home_institutions = { shown: true, universities: [], colleges: [] };
    open('/');
    expect(await screen.findByText(text.ctaTitle)).toBeInTheDocument();
    expect(screen.queryByText(text.listTitle)).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('offers only places with material in the filters', async () => {
    data.home_institutions = {
      shown: true,
      universities: [{ name: 'Uni Two', slug: 'uni-two', member: false }],
      colleges: [],
    };
    data.search_materials = [];
    data.colleges_for_university = [];
    open('/explore');
    await userEvent.click(await button(en.catalogue.filters));
    await userEvent.click(await screen.findByLabelText(en.place.university));
    expect(await screen.findByRole('option', { name: 'Uni Two' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Uni One' })).not.toBeInTheDocument();
  });
});

describe('registration', () => {
  it('makes the account, and the emailed link leads on to the details', async () => {
    open('/institutions');
    await userEvent.type(await screen.findByLabelText(text.yourName), 'Asha');
    await userEvent.type(screen.getByLabelText(text.officialEmail), 'office@college.test');
    await userEvent.type(screen.getByLabelText(en.auth.password), 'Long-enough-1');
    await userEvent.click(await button(en.auth.signUp));
    expect(await screen.findByText(en.auth.checkEmail)).toBeInTheDocument();
    expect(calls.signUp).toHaveBeenCalledWith(
      'Asha',
      'office@college.test',
      'Long-enough-1',
      '/onboarding?as=institution',
    );
  });

  it('asks a signed-in student to use another account', async () => {
    account = studentAccount;
    open('/institutions');
    expect(await screen.findByText(text.ownAccount)).toBeInTheDocument();
  });

  it('offers student and institution, and no teacher', async () => {
    account = newAccount;
    open('/onboarding');
    expect(await screen.findAllByRole('radio')).toHaveLength(2);
    expect(screen.queryByText(/teacher/i)).not.toBeInTheDocument();
  });

  it('sends the details once everything needed is there', async () => {
    account = newAccount;
    open('/onboarding?as=institution');
    await userEvent.click(await button(text.send));
    expect(await screen.findByText(en.forms.fixErrors)).toBeInTheDocument();
    expect(calls.rpc).not.toHaveBeenCalledWith('save_institution_profile', expect.anything());

    await userEvent.click(screen.getByLabelText(text.kinds.university));
    await choose(await screen.findByLabelText(text.university), 'Uni One');
    await userEvent.type(screen.getByLabelText(text.website), 'uni.test');
    await userEvent.type(screen.getByLabelText(text.role), 'Librarian');
    for (const box of screen.getAllByRole('checkbox')) await userEvent.click(box);
    await userEvent.click(await button(text.send));
    await waitFor(() =>
      expect(calls.rpc).toHaveBeenCalledWith(
        'save_institution_profile',
        expect.objectContaining({
          p_kind: 'university',
          p_university_id: 'uni-1',
          p_college_id: null,
          p_website: 'https://uni.test',
          p_contact_name: 'Asha',
          p_contact_role: 'Librarian',
          p_authorised: true,
          p_accept_terms: true,
        }),
      ),
    );
  });

  it('shows the reason when it was not accepted', async () => {
    account = {
      ...institutionAccount,
      institution: {
        ...registration,
        status: 'rejected',
        review_note: 'Wrong college',
      },
    };
    open('/upload');
    expect(await screen.findByText('Wrong college')).toBeInTheDocument();
    expect(await button(text.sendAgain)).toBeInTheDocument();
  });

  it('fixes the place of an upload to the institution', async () => {
    account = {
      ...institutionAccount,
      can_upload: true,
      institution: { ...registration, status: 'verified', college_id: 'col-1' },
    };
    data.my_submissions = [];
    data.my_upload_options = { types: ['pyq', 'notes'], max_bytes: 1000 };
    open('/upload');
    expect(await screen.findByText(text.uploadAs)).toBeInTheDocument();
    expect(screen.queryByLabelText(en.place.university)).not.toBeInTheDocument();
  });
});

describe('admin', () => {
  beforeEach(() => {
    account = { ...studentAccount, account_type: 'admin', can_upload: true, student: null };
  });

  it('verifies a registration only after a second press', async () => {
    data.admin_institutions = [
      {
        id: 'user-9',
        kind: 'college',
        name: 'GDC Sopore',
        university_name: 'Uni One',
        university_other: null,
        college_other: 'GDC Sopore',
        website: 'https://college.test',
        contact_name: 'Asha',
        contact_role: 'Principal',
        message: null,
        status: 'pending',
        review_note: null,
        email: 'office@college.test',
        account_status: 'active',
        uploads: 0,
        updated_at: '2027-01-01T00:00:00Z',
      },
    ];
    open('/admin/institutions');
    await userEvent.click(await button(en.admin.institution.verify));
    expect(calls.rpc).not.toHaveBeenCalledWith('admin_review_institution', expect.anything());
    // A website typed by a stranger is never a link.
    expect(screen.queryByRole('link', { name: /college\.test/ })).not.toBeInTheDocument();
    await userEvent.click(await button(en.admin.institution.verify));
    expect(calls.rpc).toHaveBeenCalledWith(
      'admin_review_institution',
      expect.objectContaining({ p_user: 'user-9', p_decision: 'verify', p_college: null }),
    );
  });

  it('chooses what the home page shows', async () => {
    data.admin_home_list = {
      shown: true,
      entries: [{ kind: 'university', id: 'uni-1', name: 'Uni One', on_home: true, materials: 2 }],
    };
    open('/admin/institutions?view=home');
    await userEvent.click(await screen.findByLabelText(/^Uni One/));
    expect(calls.rpc).toHaveBeenCalledWith('admin_set_on_home', {
      p_kind: 'university',
      p_ids: ['uni-1'],
      p_shown: false,
    });
    await userEvent.click(screen.getByLabelText(en.admin.institution.showSection));
    expect(calls.rpc).toHaveBeenCalledWith('admin_show_home_list', { p_shown: false });
  });
});
