import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { Notice } from '@/components/common/Notice';
import { TextField } from '@/components/forms/Field';
import { useForm } from '@/components/forms/useForm';
import { Button } from '@/components/ui/button';
import { errorKey } from '@/features/auth/errors';
import { checkCode, startSetup, type Enrolment, type SecondStep } from '@/features/auth/secondStep';
import { useMessage } from '@/i18n/useMessage';
import { AdminHeading } from './shared';

const codeSchema = z.object({
  code: z
    .string()
    .transform((value) => value.replace(/\s/g, ''))
    .pipe(z.string().regex(/^\d{6}$/, { error: 'forms.codeInvalid' })),
});

function CodeForm({ factorId }: { factorId: string }) {
  const { t } = useTranslation();
  const message = useMessage();
  const queryClient = useQueryClient();
  const form = useForm(codeSchema, async ({ code }) => {
    await checkCode(factorId, code);
    await queryClient.invalidateQueries({ queryKey: ['account'] });
  });
  return (
    <form noValidate onSubmit={form.onSubmit} className="space-y-5">
      <TextField
        name="code"
        label={t('secondStep.code')}
        hint={t('secondStep.codeHint')}
        error={message(form.errors.code)}
        inputMode="numeric"
        autoComplete="one-time-code"
        dir="ltr"
        className="max-w-48"
      />
      {form.failure ? <Notice tone="error">{t(form.failure)}</Notice> : null}
      <Button type="submit" disabled={form.pending}>
        {form.pending ? t('common.working') : t('secondStep.confirm')}
      </Button>
    </form>
  );
}

export function SecondStepPage({ step }: { step: Exclude<SecondStep, { status: 'done' }> }) {
  const { t } = useTranslation();
  const [setup, setSetup] = useState<Enrolment | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<ReturnType<typeof errorKey> | null>(null);
  async function begin() {
    setPending(true);
    setFailure(null);
    try {
      setSetup(await startSetup());
    } catch (error) {
      setFailure(errorKey(error));
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="max-w-xl">
      <AdminHeading title={t('secondStep.title')} text={t('secondStep.text')} />
      <div className="space-y-5 surface p-5 sm:p-6">
        {step.status === 'verify' ? (
          <CodeForm factorId={step.factorId} />
        ) : setup ? (
          <>
            <p>{t('secondStep.scan')}</p>
            <img
              src={setup.qrCode}
              alt={t('secondStep.qr')}
              className="size-48 rounded-2xl border bg-white p-2"
            />
            <p className="text-sm">
              {t('secondStep.key')}{' '}
              <code dir="ltr" className="break-all">
                {setup.secret}
              </code>
            </p>
            <CodeForm factorId={setup.factorId} />
          </>
        ) : (
          <>
            <p>{t('secondStep.setupText')}</p>
            {failure ? <Notice tone="error">{t(failure)}</Notice> : null}
            <Button disabled={pending} onClick={() => void begin()}>
              {t('secondStep.begin')}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
