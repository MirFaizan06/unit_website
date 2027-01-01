import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as authApi from '@/features/auth/api';
import { en } from '@/i18n/en';
import { ur } from '@/i18n/ur';
import { studentAccount } from '@/test/fakes';
import { Providers } from './Providers';
import { routes } from './routes';

const rpc = vi.hoisted(() => vi.fn());
let account: authApi.Account;
vi.mock('@/features/auth/api', async (original) => ({
  ...(await original<typeof authApi>()),
  watchSession: (listener: (session: unknown) => void) => {
    listener({ user: { id: account.id } });
    return () => undefined;
  },
  fetchAccount: () => Promise.resolve(account),
}));
vi.mock('@/features/auth/secondStep', () => ({
  useSecondStep: () => ({ data: { status: 'done' } }),
}));
vi.mock('@/lib/supabase', () => {
  const lists: Record<string, unknown[]> = {
    universities: [{ id: 'uni-1', name: 'Uni One', slug: 'uni-one', status: 'active' }],
    subjects: [{ id: 'sub-1', name: 'Botany', slug: 'botany', status: 'active' }],
    colleges: [
      { id: 'col-1', name: 'GDC Sopore', status: 'active', aliases: [] },
      { id: 'col-2', name: 'Old College', status: 'inactive', aliases: ['OC'] },
    ],
    college_university_mappings: [],
    profiles: [{ status_reason: 'Shared private papers' }],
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

const person = {
  id: 'user-2',
  display_name: 'Bilal',
  email: 'b•••@example.test',
  account_type: 'teacher',
  account_status: 'active',
  activation_status: 'pending_activation',
  is_verified: false,
  can_upload: false,
  created_at: '2026-01-01T00:00:00Z',
  bio: null,
  professional_bio: null,
  status_reason: null,
  semester: null,
  places: ['Uni One: Botany'],
  uploads: 0,
  history: [],
};
const report = {
  id: 'rep-1',
  material_id: 'mat-1',
  slug: 'paper',
  title: 'Paper',
  material_type: 'notes',
  reason_code: 'personal_information',
  details: null,
  reporter: 'Asha',
  open_reports: 2,
  created_at: '2026-01-01T00:00:00Z',
};
let data: Record<string, unknown>;

beforeEach(() => {
  account = { ...studentAccount, account_type: 'admin', can_upload: true, student: null };
  data = {
    admin_overview: {
      pending_review: 3,
      teachers_waiting: 1,
      applications: 0,
      reports: 0,
      published: 45,
      contributors: 2,
      storage_bytes: 9_000_000,
    },
    admin_audit: [
      {
        id: 'log-1',
        admin: 'Asha',
        action: 'user.suspend',
        metadata: { name: 'Bilal', reason: 'Spam' },
        created_at: '2026-01-01T00:00:00Z',
      },
    ],
    admin_users: [person],
    admin_user: person,
    admin_reports: [report],
    my_application: null,
  };
  rpc
    .mockReset()
    .mockImplementation((name: string) =>
      Promise.resolve({ data: data[name] ?? null, error: null }),
    );
});

function open(path: string) {
  render(
    <Providers>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />
    </Providers>,
  );
}
const button = (name: string) => screen.findByRole('button', { name });

it('hides every admin page from other people, without asking for its data', async () => {
  account = studentAccount;
  for (const path of ['', '/review', '/people', '/reports', '/log', '/lists']) {
    open(`/admin${path}`);
    expect((await screen.findAllByText(en.pages.notFound.title)).length).toBeGreaterThan(0);
  }
  expect(rpc.mock.calls.filter(([name]) => String(name).startsWith('admin'))).toEqual([]);
  expect(screen.queryByRole('link', { name: en.nav.admin })).not.toBeInTheDocument();
});

it('shows what is waiting and the latest changes in words', async () => {
  open('/admin');
  const row = await screen.findByRole('link', { name: /Uploads to review/ });
  expect(within(row).getByText('3')).toBeInTheDocument();
  expect(await screen.findByText(en.admin.actions.user_suspend)).toBeInTheDocument();
  expect(screen.getByText('Spam')).toBeInTheDocument();
});

it('approves a teacher only after a second press', async () => {
  open('/admin/people/user-2');
  await userEvent.click(await button(en.admin.changes.activate));
  expect(rpc).not.toHaveBeenCalledWith('admin_change_user', expect.anything());
  expect(screen.getByText(en.admin.explain.activate)).toBeInTheDocument();
  await userEvent.click(await button(en.admin.changes.activate));
  expect(rpc).toHaveBeenCalledWith('admin_change_user', {
    p_user: 'user-2',
    p_change: 'activate',
    p_reason: null,
  });
});

it('needs a reason before suspending', async () => {
  open('/admin/people/user-2');
  await userEvent.click(await button(en.admin.changes.suspend));
  expect(await button(en.admin.changes.suspend)).toBeDisabled();
  await userEvent.type(screen.getByLabelText(en.files.reason), 'Spam');
  await userEvent.click(await button(en.admin.changes.suspend));
  expect(rpc).toHaveBeenCalledWith(
    'admin_change_user',
    expect.objectContaining({ p_change: 'suspend', p_reason: 'Spam' }),
  );
});

it('hides reported material', async () => {
  open('/admin/reports');
  expect(await screen.findByText(en.report.reasons.personal_information)).toBeInTheDocument();
  await userEvent.click(await button(en.admin.hideMaterial));
  await userEvent.click(await button(en.admin.hideMaterial));
  expect(rpc).toHaveBeenCalledWith(
    'admin_resolve_report',
    expect.objectContaining({ p_report: 'rep-1', p_hide: true }),
  );
});

it('edits a college found by its other name', async () => {
  open('/admin/lists');
  await screen.findByText('GDC Sopore');
  await userEvent.type(screen.getByRole('searchbox'), 'oc');
  await waitFor(() => expect(screen.queryByText('GDC Sopore')).not.toBeInTheDocument());
  await userEvent.click(await button('Edit Old College'));
  await userEvent.click(screen.getByRole('checkbox', { name: en.admin.offered }));
  await userEvent.click(await button(en.common.save));
  expect(rpc).toHaveBeenCalledWith('admin_save_entry', {
    p_kind: 'college',
    p_id: 'col-2',
    p_name: 'Old College',
    p_active: true,
    p_aliases: ['OC'],
  });
});

describe('for everyone', () => {
  it('lets a student ask to upload, with a proper reason', async () => {
    account = studentAccount;
    open('/upload');
    await userEvent.click(await button(en.contribute.send));
    expect(screen.getByText(en.contribute.reasonShort)).toBeInTheDocument();
    await userEvent.type(
      screen.getByLabelText(en.contribute.reason),
      'I have my own notes for all units.',
    );
    await userEvent.click(screen.getByRole('combobox', { name: en.contribute.subjects }));
    await userEvent.click(await screen.findByRole('option', { name: 'Botany' }));
    data.my_application = { status: 'pending', review_note: null, can_apply_again: false };
    await userEvent.click(await button(en.contribute.send));
    expect(await screen.findByText(en.contribute.pending)).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith('apply_to_contribute', {
      p_reason: 'I have my own notes for all units.',
      p_subjects: ['sub-1'],
      p_sample: null,
    });
  });

  it('tells a suspended person why', async () => {
    account = { ...studentAccount, account_status: 'suspended' };
    open('/profile');
    expect(await screen.findByText(/Shared private papers/)).toBeInTheDocument();
  });
});

it('has words in both languages for every action the database records', () => {
  const recorded = Object.keys(en.admin.actions);
  expect(Object.keys(ur.admin.actions)).toEqual(recorded);
  expect(recorded).toHaveLength(32);
});
