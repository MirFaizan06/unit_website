import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import type * as authContext from '@/features/auth/context';
import { googleRewardedAd } from '@/features/files/adGate';
import type * as adGate from '@/features/files/adGate';
import { DownloadButton } from '@/features/files/DownloadButton';
import { en } from '@/i18n/en';
import { Providers } from './Providers';

const { prepare, ad } = vi.hoisted(() => ({ prepare: vi.fn(), ad: vi.fn() }));
vi.mock('@/features/auth/context', async (original) => ({
  ...(await original<typeof authContext>()),
  useAuth: () => ({ status: 'signedIn' }),
}));
vi.mock('@/features/files/adGate', async (original) => ({
  ...(await original<typeof adGate>()),
  hasAds: true,
  runAdStep: ad,
}));
vi.mock('@/features/files/api', () => ({
  prepareDownload: prepare,
  reportDownloadStarted: () => Promise.resolve(),
}));

beforeEach(() => {
  ad.mockReset().mockResolvedValue(undefined);
  prepare
    .mockReset()
    .mockImplementation((_material: string, _intent: string, done: boolean) =>
      Promise.resolve(done ? { adRequired: false, downloadUrl: '#file' } : { adRequired: true }),
    );
  render(
    <Providers>
      <MemoryRouter>
        <DownloadButton materialId="mat-1" slug="paper" />
      </MemoryRouter>
    </Providers>,
  );
});
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));

it('asks first, then shows the ad, then downloads', async () => {
  await press(en.files.download);
  await screen.findByRole('region', { name: en.files.adTitle });
  expect(ad).not.toHaveBeenCalled();
  await press(en.files.adWatch);
  await screen.findByText(en.files.started);
  expect(ad).toHaveBeenCalledOnce();
  expect(prepare.mock.calls[0]?.[1]).toBe(prepare.mock.calls[1]?.[1]);
});

it('shows no second ad when the download failed after the first', async () => {
  await press(en.files.download);
  await screen.findByRole('region', { name: en.files.adTitle });
  prepare.mockRejectedValueOnce(new Error('SERVER_ERROR'));
  await press(en.files.adWatch);
  await screen.findByText(en.errors.generic);
  await press(en.files.download);
  await screen.findByText(en.files.started);
  expect(ad).toHaveBeenCalledOnce();
});

it('can be declined', async () => {
  await press(en.files.download);
  await screen.findByRole('region', { name: en.files.adTitle });
  await press(en.common.cancel);
  expect(screen.getByRole('button', { name: en.files.download })).toBeEnabled();
});

it('follows a Google ad from its request to its end, without personal choice of ads', async () => {
  const listeners = new Map<string, (event: object) => void>();
  const slot = { addService: vi.fn(), setConfig: vi.fn() };
  const ads = {
    addEventListener: (name: string, listener: (event: object) => void) =>
      listeners.set(name, listener),
    removeEventListener: (name: string) => listeners.delete(name),
    setPrivacySettings: vi.fn(),
  };
  const google = {
    cmd: { push: (run: () => void) => run() },
    enums: { OutOfPageFormat: { REWARDED: 4 } },
    defineOutOfPageSlot: vi.fn(() => slot),
    destroySlots: vi.fn(),
    enableServices: vi.fn(),
    display: vi.fn(),
    pubads: () => ads,
  };
  const onShown = vi.fn();
  const over = googleRewardedAd('/1/ad').show(onShown, new AbortController().signal);
  const script = document.querySelector<HTMLScriptElement>('script[src*="doubleclick"]');
  Object.assign(window, { googletag: google });
  script?.onload?.(new Event('load'));
  await vi.waitFor(() => expect(google.display).toHaveBeenCalledWith(slot));
  expect(ads.setPrivacySettings).toHaveBeenCalledWith({ nonPersonalizedAds: true });
  const makeRewardedVisible = vi.fn();
  listeners.get('rewardedSlotReady')?.({ slot, makeRewardedVisible });
  expect(onShown).toHaveBeenCalled();
  expect(makeRewardedVisible).toHaveBeenCalled();
  listeners.get('rewardedSlotClosed')?.({ slot });
  await over;
  expect(google.destroySlots).toHaveBeenCalledWith([slot]);
  expect(listeners.size).toBe(0);

  // One that never comes is cleared away, so it cannot appear over something else later.
  const giveUp = new AbortController();
  const never = googleRewardedAd('/1/ad').show(onShown, giveUp.signal);
  await vi.waitFor(() => expect(google.display).toHaveBeenCalledTimes(2));
  giveUp.abort();
  await never;
  expect(google.destroySlots).toHaveBeenCalledTimes(2);
});
