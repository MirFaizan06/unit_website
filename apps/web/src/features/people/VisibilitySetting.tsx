import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Notice } from '@/components/common/Notice';
import { setProfilePublic } from '@/features/auth/api';
import { useAccount } from '@/features/auth/context';
import { errorKey } from '@/features/auth/errors';

export function VisibilitySetting() {
  const { t } = useTranslation();
  const account = useAccount();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<ReturnType<typeof errorKey> | null>(null);
  async function change(value: boolean) {
    setPending(true);
    setFailure(null);
    try {
      await setProfilePublic(account.id, value);
      await queryClient.invalidateQueries({ queryKey: ['account'] });
    } catch (error) {
      setFailure(errorKey(error));
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="surface p-5 sm:p-6">
      <h2 className="mb-4 text-2xl font-extrabold">{t('people.visibility')}</h2>
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          className="mt-1 size-5 shrink-0 accent-primary"
          checked={account.is_public}
          disabled={pending}
          aria-describedby="visibility-hint"
          onChange={(event) => void change(event.target.checked)}
        />
        <span>{t('people.makePublic')}</span>
      </label>
      <p id="visibility-hint" className="mt-2 max-w-prose text-sm text-muted-foreground">
        {t('people.makePublicHint')}
      </p>
      {failure ? (
        <Notice tone="error" className="mt-4">
          {t(failure)}
        </Notice>
      ) : null}
      <p className="mt-4">
        <Link
          to={`/people/${account.id}`}
          className="underline underline-offset-4 hover:text-primary"
        >
          {t('people.viewOwn')}
        </Link>
      </p>
    </section>
  );
}
