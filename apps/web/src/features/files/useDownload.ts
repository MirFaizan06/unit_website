import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { errorKey } from '@/features/auth/errors';
import { hasAds, runAdStep } from './adGate';
import { prepareDownload, reportDownloadStarted } from './api';

function startBrowserDownload(url: string) {
  const link = document.createElement('a');
  link.href = url;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
}

/** `offer` means the person is asked whether to watch an ad first. */
type State = 'idle' | 'working' | 'offer' | 'ad' | 'started';

export function useDownload(materialId: string, slug: string) {
  const queryClient = useQueryClient();
  // Kept after a failure, so trying again is the same download: it counts once and shows
  // one ad.
  const intent = useRef<string | null>(null);
  const adDone = useRef(!hasAds);
  const [state, setState] = useState<State>('idle');
  const [failure, setFailure] = useState<ReturnType<typeof errorKey> | null>(null);

  async function download() {
    if (state === 'working' || state === 'ad') return;
    setState('working');
    setFailure(null);
    intent.current ??= crypto.randomUUID();
    const id = intent.current;
    try {
      const answer = await prepareDownload(materialId, id, adDone.current);
      if (answer.adRequired) return setState('offer');
      if (!answer.downloadUrl) throw new Error('SERVER_ERROR');
      startBrowserDownload(answer.downloadUrl);
      intent.current = null;
      adDone.current = !hasAds;
      setState('started');
      // Only statistics from here on. A failure must not look like a failed download.
      await reportDownloadStarted(id)
        .then(() => queryClient.invalidateQueries({ queryKey: ['material', slug] }))
        .catch(() => undefined);
    } catch (error) {
      setFailure(errorKey(error));
      setState('idle');
    }
  }
  async function watchAd() {
    if (state !== 'offer') return;
    setState('ad');
    await runAdStep();
    adDone.current = true;
    await download();
  }
  return { state, failure, download, watchAd, cancel: () => setState('idle') };
}
