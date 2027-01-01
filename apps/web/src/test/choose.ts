import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

/** Opens one of the site's dropdowns and picks the entry with this text. */
export async function choose(dropdown: HTMLElement, name: string) {
  const user = userEvent.setup();
  await user.click(dropdown);
  await user.click(await screen.findByRole('option', { name }));
}
