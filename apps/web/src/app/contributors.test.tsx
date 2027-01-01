import { render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, it, vi } from 'vitest';
import { en } from '@/i18n/en';
import { Providers } from './Providers';
import { routes } from './routes';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', () => ({
  supabase: null,
  requireSupabase: () => ({ rpc }),
}));

const person = (name: string, account_type: string, id: string | null) => ({
  id,
  name,
  account_type,
  is_verified: false,
  published: 2,
  downloads: 9,
  subjects: ['Botany'],
});
const open = (people: object[]) => {
  rpc.mockResolvedValue({
    data: { total: people.length, published: 4, downloads: 18, people },
    error: null,
  });
  render(
    <Providers>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/contributors'] })} />
    </Providers>,
  );
};

it('thanks institutions and students apart, and links only where a profile may be opened', async () => {
  open([person('Bilal', 'institution', null), person('Asha', 'student', 'user-2')]);
  await screen.findByRole('heading', { level: 1, name: en.contributors.title });
  expect(
    screen.getByRole('heading', { name: en.contributors.groups.institution.title }),
  ).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Asha' })).toHaveAttribute('href', '/people/user-2');
  const bilal = screen.getByRole('heading', { name: 'Bilal' });
  expect(within(bilal).queryByRole('link')).toBeNull();
});

it('invites the first contributor when there is nobody yet', async () => {
  open([]);
  expect(await screen.findByText(en.contributors.emptyTitle)).toBeInTheDocument();
});
