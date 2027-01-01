import { render, screen } from '@testing-library/react';
import axe from 'axe-core';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, it, vi } from 'vitest';
import type * as authApi from '@/features/auth/api';
import { studentAccount } from '@/test/fakes';
import { Providers } from './Providers';
import { routes } from './routes';

vi.mock('@/features/auth/api', async (original) => ({
  ...(await original<typeof authApi>()),
  watchSession: (listener: (session: unknown) => void) => {
    listener(window.location.hash === '#member' ? { user: { id: studentAccount.id } } : null);
    return () => undefined;
  },
  fetchAccount: () => Promise.resolve(studentAccount),
}));

// Without styles, colours cannot be judged and the desktop and phone menus are both present.
// Those two rules were checked in a browser instead.
it.each([
  ['/', ''],
  ['/sign-in', ''],
  ['/sign-up', ''],
  ['/explore', ''],
  ['/guidelines', ''],
  ['/contributors', ''],
  ['/institutions', ''],
  ['/profile', '#member'],
  ['/following', '#member'],
])('finds no accessibility problems on %s', async (path, hash) => {
  window.location.hash = hash;
  const { container } = render(
    <Providers>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />
    </Providers>,
  );
  await screen.findByRole('heading', { level: 1 });
  const { violations } = await axe.run(container, {
    resultTypes: ['violations'],
    rules: { 'color-contrast': { enabled: false }, 'landmark-unique': { enabled: false } },
  });
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);
});
