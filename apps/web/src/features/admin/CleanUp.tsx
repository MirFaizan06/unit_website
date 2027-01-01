import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Notice } from '@/components/common/Notice';
import { errorKey } from '@/features/auth/errors';
import { cleanUpFiles } from '@/features/files/api';
import { useFormat } from '@/features/files/format';
import { fileServiceUrl } from '@/lib/supabase';
import { Failure } from './shared';
import { Button } from '@/components/ui/button';

export function CleanUp() {
  const { t } = useTranslation();
  const format = useFormat();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const [deleted, setDeleted] = useState<number | null>(null);
  const [failure, setFailure] = useState<ReturnType<typeof errorKey> | null>(null);
  async function run() {
    setPending(true);
    setFailure(null);
    setDeleted(null);
    try {
      setDeleted(await cleanUpFiles());
      void queryClient.invalidateQueries({ queryKey: ['account', 'admin'] });
    } catch (error) {
      setFailure(errorKey(error));
    } finally {
      setPending(false);
    }
  }
  if (!fileServiceUrl) return null;
  return (
    <section className="mt-10">
      <h2 className="text-2xl font-extrabold">{t('cleanUp.title')}</h2>
      <p className="mt-1 mb-4 max-w-prose text-muted-foreground">{t('cleanUp.text')}</p>
      <Button variant="outline" disabled={pending} onClick={() => void run()}>
        {pending ? t('common.working') : t('cleanUp.run')}
      </Button>
      {deleted === null ? null : (
        <Notice tone="success" className="mt-4">
          {t('cleanUp.done', { number: format.number(deleted) })}
        </Notice>
      )}
      <Failure failure={failure} />
    </section>
  );
}
