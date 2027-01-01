import { Download, Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Notice } from '@/components/common/Notice';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/context';
import { useDownload } from './useDownload';

export function DownloadButton({ materialId, slug }: { materialId: string; slug: string }) {
  const { t } = useTranslation();
  const auth = useAuth();
  const { state, failure, download, watchAd, cancel } = useDownload(materialId, slug);
  if (auth.status !== 'signedIn') {
    return (
      <Button asChild>
        <Link to={`/sign-in?${new URLSearchParams({ next: `/materials/${slug}` })}`}>
          {t('files.signInToDownload')}
        </Link>
      </Button>
    );
  }
  if (state === 'offer' || state === 'ad') {
    return (
      <section aria-label={t('files.adTitle')} className="w-full dashed p-4 sm:p-5">
        <p className="text-lg font-extrabold">{t('files.adTitle')}</p>
        <p className="mt-1 max-w-prose text-sm">{t('files.adText')}</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button autoFocus disabled={state === 'ad'} onClick={() => void watchAd()}>
            <Play aria-hidden />
            {t(state === 'ad' ? 'files.adLoading' : 'files.adWatch')}
          </Button>
          <Button variant="outline" disabled={state === 'ad'} onClick={cancel}>
            {t('common.cancel')}
          </Button>
        </div>
      </section>
    );
  }
  return (
    <div className="space-y-3">
      <Button disabled={state === 'working'} onClick={() => void download()}>
        <Download aria-hidden />
        {t(state === 'working' ? 'files.preparing' : 'files.download')}
      </Button>
      {state === 'started' ? <Notice tone="success">{t('files.started')}</Notice> : null}
      {failure ? <Notice tone="error">{t(failure)}</Notice> : null}
    </div>
  );
}
