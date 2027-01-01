import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as authApi from '@/features/auth/api';
import { runAdStep } from '@/features/files/adGate';
import { en } from '@/i18n/en';
import { studentAccount } from '@/test/fakes';
import { choose } from '@/test/choose';
import { Providers } from './Providers';
import { routes } from './routes';

const rpc = vi.hoisted(() => vi.fn());
let account: authApi.Account | null;
vi.mock('@/features/auth/api', async (original) => ({
  ...(await original<typeof authApi>()),
  watchSession: (listener: (session: unknown) => void) => {
    listener(account ? { user: { id: account.id } } : null);
    return () => undefined;
  },
  fetchAccount: () => Promise.resolve(account),
}));
vi.mock('@/features/auth/secondStep', () => ({
  useSecondStep: () => ({ data: { status: 'done' } }),
}));
vi.mock('@/lib/supabase', () => {
  const query = (data: unknown[]) => {
    const builder = {
      select: () => builder,
      eq: () => builder,
      order: () => builder,
      then: (resolve: (value: object) => void) => resolve({ data, error: null }),
    };
    return builder;
  };
  const lists: Record<string, unknown[]> = {
    universities: [{ id: 'uni-1', name: 'Uni One', slug: 'uni-one' }],
    subjects: [{ id: 'sub-1', name: 'Botany', slug: 'botany' }],
  };
  const client = {
    rpc,
    from: (table: string) => query(lists[table] ?? []),
    auth: { getSession: () => Promise.resolve({ data: { session: { access_token: 'token' } } }) },
  };
  return { supabase: client, requireSupabase: () => client, fileServiceUrl: 'https://files.test' };
});

const admin: authApi.Account = {
  ...studentAccount,
  account_type: 'admin',
  can_upload: true,
  student: null,
};
const material = {
  id: 'mat-1',
  slug: 'paper',
  title: 'Paper',
  description: null,
  material_type: 'notes',
  semester: 1,
  exam_year: null,
  exam_session: null,
  paper_code: null,
  course_type: null,
  language_code: null,
  provenance_status: 'unverified',
  provenance_note: null,
  file_size_bytes: 1000,
  page_count: null,
  subject_name: 'Botany',
  subject_slug: 'botany',
  college_name: null,
  college_slug: null,
  university_name: 'Uni One',
  university_slug: 'uni-one',
  uploader_id: null,
  uploader_display: 'Asha',
  download_count: 0,
  published_at: '2026-01-01T00:00:00Z',
  created_at: '2026-01-01T00:00:00Z',
};
type Call = { path: string; body: Record<string, unknown> };
let calls: Call[];
let answers: Partial<Record<string, () => Response>>;
let sentFiles: XMLHttpRequestBodyInit[];

beforeEach(() => {
  account = studentAccount;
  calls = [];
  sentFiles = [];
  answers = {
    'downloads/prepare': () =>
      Response.json({ adRequired: false, downloadUrl: 'https://r2.test/file' }),
    'downloads/started': () => Response.json({}),
    'uploads/prepare': () =>
      Response.json({ uploadId: 'up-1', uploadUrl: 'https://r2.test/put', requiredHeaders: {} }),
    'uploads/complete': () => Response.json({ status: 'pending_review' }),
    'admin/file': () => Response.json({ downloadUrl: 'https://r2.test/file' }),
  };
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit) => {
      const path = url.replace('https://files.test/v1/', '');
      calls.push({ path, body: JSON.parse(init.body as string) as Call['body'] });
      return Promise.resolve(answers[path]?.() ?? Response.error());
    }),
  );
  vi.stubGlobal(
    'XMLHttpRequest',
    class {
      upload = {};
      status = 200;
      onload = () => undefined;
      open() {}
      setRequestHeader() {}
      send(body: XMLHttpRequestBodyInit) {
        sentFiles.push(body);
        this.onload();
      }
    },
  );
  rpc.mockReset().mockImplementation((name: string) => {
    const data: Record<string, unknown> = {
      material_by_slug: material,
      my_upload_options: { types: ['notes'], max_bytes: 1000 },
      my_submissions: [],
      review_queue: [material],
      colleges_for_university: [],
    };
    return Promise.resolve({ data: data[name] ?? null, error: null });
  });
});
afterEach(() => vi.unstubAllGlobals());

function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <Providers>
      <RouterProvider router={router} />
    </Providers>,
  );
  return router;
}
const paths = () => calls.map((call) => call.path);

describe('download button', () => {
  const clicked = vi.fn();
  beforeEach(() => {
    clicked.mockReset();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked(this.href);
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('asks for nothing until it is pressed, then downloads and reports the start', async () => {
    open('/materials/paper');
    const button = await screen.findByRole('button', { name: en.files.download });
    expect(calls).toEqual([]);
    await userEvent.click(button);
    expect(await screen.findByText(en.files.started)).toBeInTheDocument();
    expect(clicked).toHaveBeenCalledWith('https://r2.test/file');
    await waitFor(() => expect(paths()).toEqual(['downloads/prepare', 'downloads/started']));
  });

  it('keeps the same attempt after a failure, so it counts once', async () => {
    const good = answers['downloads/prepare'];
    answers['downloads/prepare'] = () =>
      Response.json({ error: { code: 'SERVER_ERROR' } }, { status: 500 });
    open('/materials/paper');
    const button = await screen.findByRole('button', { name: en.files.download });
    await userEvent.click(button);
    expect(await screen.findByText(en.errors.generic)).toBeInTheDocument();
    expect(clicked).not.toHaveBeenCalled();
    answers['downloads/prepare'] = good;
    await userEvent.click(button);
    await screen.findByText(en.files.started);
    expect(calls[1]?.body.downloadIntentId).toBe(calls[0]?.body.downloadIntentId);
  });

  it('never asks about ads while none are set up', async () => {
    open('/materials/paper');
    await userEvent.click(await screen.findByRole('button', { name: en.files.download }));
    await screen.findByText(en.files.started);
    expect(calls[0]?.body.adStepDone).toBe(true);
    expect(document.querySelector('script[src*="doubleclick"]')).toBeNull();
  });

  it('does not call a download failed when only the counting failed', async () => {
    answers['downloads/started'] = () => Response.json({}, { status: 500 });
    open('/materials/paper');
    await userEvent.click(await screen.findByRole('button', { name: en.files.download }));
    await screen.findByText(en.files.started);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('sends signed-out visitors to sign in and back', async () => {
    account = null;
    open('/materials/paper');
    expect(await screen.findByRole('link', { name: en.files.signInToDownload })).toHaveAttribute(
      'href',
      '/sign-in?next=%2Fmaterials%2Fpaper',
    );
  });
});

it('never lets a broken or stuck ad hold up a download, or cuts off one that is showing', async () => {
  await runAdStep({ show: () => Promise.reject(new Error('blocked')) });
  await runAdStep({ show: () => new Promise(() => undefined) }, 5);
  let closed = false;
  await runAdStep(
    {
      show: async (onShown) => {
        onShown();
        await new Promise((resolve) => setTimeout(resolve, 40));
        closed = true;
      },
    },
    5,
  );
  expect(closed).toBe(true);
});

describe('upload page', () => {
  const pdf = (size = 100) =>
    new File(['x'.repeat(size)], 'notes.pdf', { type: 'application/pdf' });

  it('is closed to accounts that may not upload', async () => {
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
    open('/upload');
    expect(await screen.findByText(en.files.noAccessTitle)).toBeInTheDocument();
    expect(screen.queryByLabelText(en.files.file)).not.toBeInTheDocument();
  });

  it('marks what is missing and refuses a file that is too large', async () => {
    account = { ...studentAccount, can_upload: true };
    open('/upload');
    await userEvent.upload(await screen.findByLabelText(en.files.file), pdf(1001));
    await userEvent.click(screen.getByRole('button', { name: en.files.submit }));
    expect(screen.getByText(en.errors.fileSize)).toBeInTheDocument();
    expect(screen.getByText(en.files.titleRequired)).toBeInTheDocument();
    expect(calls).toEqual([]);
  });

  it('sends the file and its details', async () => {
    const user = userEvent.setup();
    account = { ...studentAccount, can_upload: true };
    open('/upload');
    const file = pdf();
    await user.upload(await screen.findByLabelText(en.files.file), file);
    await user.type(screen.getByLabelText(en.files.title), 'Cell notes');
    await user.click(screen.getByRole('combobox', { name: en.place.university }));
    await user.click(await screen.findByRole('option', { name: 'Uni One' }));
    await user.click(screen.getByRole('checkbox', { name: en.catalogue.wholeUniversity }));
    await user.click(screen.getByRole('combobox', { name: en.catalogue.subject }));
    await user.click(await screen.findByRole('option', { name: 'Botany' }));
    await choose(screen.getByLabelText(en.onboarding.semester), 'Semester 3');
    await user.click(screen.getByRole('checkbox', { name: en.files.permission }));
    await user.click(screen.getByRole('button', { name: en.files.submit }));
    expect(await screen.findByText(en.files.sent)).toBeInTheDocument();
    expect(paths()).toEqual(['uploads/prepare', 'uploads/complete']);
    // The next file is often for the same course.
    expect(screen.getByLabelText(en.onboarding.semester)).toHaveTextContent('Semester 3');
    expect(sentFiles).toEqual([file]);
    expect(calls[0]?.body).toMatchObject({
      contentType: 'application/pdf',
      sizeBytes: 100,
      metadata: {
        title: 'Cell notes',
        material_type: 'notes',
        university_id: 'uni-1',
        college_id: null,
        subject_id: 'sub-1',
        semester: 3,
        exam_year: null,
        permission_confirmed: true,
      },
    });
  });
});

describe('review page', () => {
  it('looks like any missing page to everyone but admins', async () => {
    open('/admin/review');
    expect(await screen.findByText(en.pages.notFound.title)).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalledWith('review_queue');
  });

  it('allows approval only after the file was opened', async () => {
    account = admin;
    const tab = { opener: {}, location: { replace: vi.fn() }, close: vi.fn() };
    vi.stubGlobal('open', () => tab);
    open('/admin/review');
    const approve = await screen.findByRole('button', { name: en.files.approve });
    expect(approve).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: en.files.openFile }));
    await waitFor(() => expect(approve).toBeEnabled());
    expect(tab.location.replace).toHaveBeenCalledWith('https://r2.test/file');
    await userEvent.click(approve);
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('review_material', {
        p_material: 'mat-1',
        p_decision: 'approve',
        p_reason: null,
        p_note: null,
      }),
    );
  });

  it('offers a plain link when the browser blocks the new tab', async () => {
    account = admin;
    vi.stubGlobal('open', () => null);
    open('/admin/review');
    await userEvent.click(await screen.findByRole('button', { name: en.files.openFile }));
    const link = await screen.findByRole('link', { name: en.files.openFile });
    expect(link).toHaveAttribute('href', 'https://r2.test/file');
    const approve = screen.getByRole('button', { name: en.files.approve });
    expect(approve).toBeDisabled();
    await userEvent.click(link);
    expect(approve).toBeEnabled();
  });

  it('needs a reason before rejecting', async () => {
    account = admin;
    open('/admin/review');
    await userEvent.click(await screen.findByRole('button', { name: en.files.reject }));
    const send = screen.getByRole('button', { name: en.files.confirmReject });
    expect(send).toBeDisabled();
    await choose(
      screen.getByRole('combobox', { name: en.files.reason }),
      en.files.reasons.unreadable,
    );
    await userEvent.click(send);
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith(
        'review_material',
        expect.objectContaining({ p_decision: 'reject', p_reason: 'unreadable' }),
      ),
    );
  });
});
