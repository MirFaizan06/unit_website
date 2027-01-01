import { Flag } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Notice } from '@/components/common/Notice';
import { controlClass, Field } from '@/components/forms/Field';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/context';
import { errorKey } from '@/features/auth/errors';
import { requireSupabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';

const reasons = [
  'wrong_details',
  'duplicate',
  'unreadable',
  'no_permission',
  'personal_information',
  'misleading',
  'other',
] as const;

export function ReportForm({ materialId }: { materialId: string }) {
  const { t } = useTranslation();
  const auth = useAuth();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [failure, setFailure] = useState<ReturnType<typeof errorKey> | null>(null);

  if (auth.status !== 'signedIn') return null;
  if (state === 'sent') return <Notice tone="success">{t('report.sent')}</Notice>;
  if (!open) {
    return (
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        <Flag aria-hidden />
        {t('report.open')}
      </Button>
    );
  }
  async function send() {
    setState('sending');
    setFailure(null);
    const { error } = await requireSupabase().rpc('report_material', {
      p_material: materialId,
      p_reason: reason,
      p_details: details.trim() || null,
    });
    if (error) setFailure(errorKey(error));
    setState(error ? 'idle' : 'sent');
  }
  return (
    <form
      noValidate
      className="space-y-5 surface p-5"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <div>
        <h2 className="text-2xl font-extrabold">{t('report.open')}</h2>
        <p className="mt-1 text-muted-foreground">{t('report.private')}</p>
      </div>
      <Field label={t('report.what')}>
        {(props) => (
          <select
            {...props}
            className={controlClass}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          >
            <option value="">{t('files.chooseReason')}</option>
            {reasons.map((value) => (
              <option key={value} value={value}>
                {t(`report.reasons.${value}`)}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label={t('report.details')} hint={t('forms.optional')}>
        {(props) => (
          <textarea
            {...props}
            dir="auto"
            rows={3}
            maxLength={1000}
            value={details}
            onChange={(event) => setDetails(event.target.value)}
            className={cn(controlClass, 'h-auto py-2.5')}
          />
        )}
      </Field>
      {failure ? <Notice tone="error">{t(failure)}</Notice> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!reason || state === 'sending'}>
          {t('report.send')}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  );
}
