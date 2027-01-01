import { parseEnv } from '@/lib/env';

/** The one place an ad provider plugs in. Whatever happens here, the download goes on:
 * a missing, blocked or slow ad must never cost someone their file. */
type AdProvider = {
  /** Settles when the ad is over, or there is none. Calls `onShown` once it is on the screen.
   * After `giveUp` the download goes on without it, so no ad may appear any more. */
  show: (onShown: () => void, giveUp: AbortSignal) => Promise<void>;
};

// The parts of Google Publisher Tag that are used here.
type Slot = {
  addService: (service: object) => void;
  setConfig: (config: { safeFrame: { forceSafeFrame: boolean } }) => void;
};
type SlotEvent = { slot: Slot; isEmpty?: boolean; makeRewardedVisible?: () => void };
type PubAds = {
  addEventListener: (name: string, listener: (event: SlotEvent) => void) => void;
  removeEventListener: (name: string, listener: (event: SlotEvent) => void) => void;
  setPrivacySettings: (settings: { nonPersonalizedAds: boolean }) => void;
};
type GoogleTag = {
  cmd: { push: (run: () => void) => void };
  enums: { OutOfPageFormat: { REWARDED: number } };
  defineOutOfPageSlot: (unit: string, format: number) => Slot | null;
  destroySlots: (slots: Slot[]) => void;
  enableServices: () => void;
  display: (slot: Slot) => void;
  pubads: () => PubAds;
};

let script: Promise<GoogleTag> | null = null;
/** Google's script is fetched only when someone has agreed to see an ad, never before. */
function loadGoogle() {
  script ??= new Promise<GoogleTag>((resolve, reject) => {
    const holder = window as unknown as { googletag?: Partial<GoogleTag> };
    holder.googletag = { cmd: [] as unknown as GoogleTag['cmd'] };
    const element = document.createElement('script');
    element.src = 'https://securepubads.g.doubleclick.net/tag/js/gpt.js';
    element.async = true;
    element.onload = () => resolve(holder.googletag as GoogleTag);
    element.onerror = () => {
      script = null;
      element.remove();
      reject(new Error('The ad script did not load'));
    };
    document.head.append(element);
  });
  return script;
}

/** Google Ad Manager's rewarded ad for websites. */
export function googleRewardedAd(unit: string): AdProvider {
  return {
    async show(onShown, giveUp) {
      const google = await loadGoogle();
      await new Promise<void>((resolve) => {
        google.cmd.push(() => {
          if (giveUp.aborted) return resolve();
          const slot = google.defineOutOfPageSlot(unit, google.enums.OutOfPageFormat.REWARDED);
          if (!slot) return resolve(); // this browser or screen cannot show one
          const ads = google.pubads();
          const listeners: Record<string, (event: SlotEvent) => void> = {
            rewardedSlotReady: (event) => {
              onShown();
              event.makeRewardedVisible?.();
            },
            rewardedSlotClosed: () => finish(),
            slotRenderEnded: (event) => {
              if (event.isEmpty) finish();
            },
          };
          const own = Object.entries(listeners).map(
            ([name, listener]) =>
              [name, (event: SlotEvent) => (event.slot === slot ? listener(event) : null)] as const,
          );
          const finish = () => {
            for (const [name, listener] of own) ads.removeEventListener(name, listener);
            giveUp.removeEventListener('abort', finish);
            google.destroySlots([slot]);
            // Google leaves its mark at the end of the address.
            if (location.hash.startsWith('#goog_')) {
              history.replaceState(history.state, '', location.pathname + location.search);
            }
            resolve();
          };
          for (const [name, listener] of own) ads.addEventListener(name, listener);
          // Many members are young, so ads are never chosen from what a person did elsewhere.
          ads.setPrivacySettings({ nonPersonalizedAds: true });
          giveUp.addEventListener('abort', finish);
          // The ad gets a page of its own on Google's address. It cannot reach this one, and it
          // works without loosening the content security policy.
          slot.setConfig({ safeFrame: { forceSafeFrame: true } });
          slot.addService(ads);
          google.enableServices();
          google.display(slot);
        });
      });
    },
  };
}

const unit = parseEnv(import.meta.env).VITE_AD_UNIT_PATH;
const provider = unit ? googleRewardedAd(unit) : null;
export const hasAds = provider !== null;
const LONGEST_WAIT = 8_000;

/** Waits a little for an ad to appear. One that did appear may take as long as it needs. */
export async function runAdStep(current: AdProvider | null = provider, wait = LONGEST_WAIT) {
  if (!current) return;
  const giveUp = new AbortController();
  const timer = setTimeout(() => giveUp.abort(), wait);
  const late = new Promise<void>((resolve) =>
    giveUp.signal.addEventListener('abort', () => resolve()),
  );
  try {
    await Promise.race([current.show(() => clearTimeout(timer), giveUp.signal), late]);
  } catch {
    // The ad failed. The person still gets the file.
  } finally {
    clearTimeout(timer);
  }
}
