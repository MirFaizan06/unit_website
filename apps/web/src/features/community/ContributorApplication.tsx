import { useQuery, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { Notice } from '@/components/common/Notice';
import { PageLoading } from '@/components/common/PageLoading';
import { controlClass, Field, TextField } from '@/components/forms/Field';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import { errorKey } from '@/features/auth/errors';
import { useSubjects } from '@/features/taxonomy/api';
import { requireSupabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';

const application = z
  .object({
    status: z.enum(['pending', 'approved', 'rejected', 'withdrawn']),
    review_note: z.string().nullable(),
    can_apply_again: z.boolean(),
  })
  .nullable();

/** Lets a student ask for permission to upload, and shows what became of it. */
export function ContributorApplication() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const subjects = useSubjects();
  const current = useQuery({
    queryKey: ['account', 'application'],
    queryFn: async () => {
      const { data, error } = await requireSupabase().rpc('my_application');
      if (error) throw error;
      return application.parse(data);
    },
  });
  const [reason, setReason] = useState('');
  const [sample, setSample] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [tried, setTried] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<ReturnType<typeof errorKey> | null>(null);

  if (current.isPending) return <PageLoading />;
  if (current.isError) return <Notice tone="error">{t('errors.generic')}</Notice>;
  const last = current.data;
  if (last?.status === 'pending') {
    return <Notice tone="warning">{t('contribute.pending')}</Notice>;
  }
  const refused =
    last?.status === 'rejected' ? (
      <Notice tone="warning">
        {t(last.can_apply_again ? 'contribute.refused' : 'contribute.refusedWait')}
        {last.review_note ? <bdi className="mt-1 block">{last.review_note}</bdi> : null}
      </Notice>
    ) : null;
  if (refused && !last?.can_apply_again) return refused;

  const errors = {
    reason: reason.trim().length < 20 ? t('contribute.reasonShort') : undefined,
    subjects: chosen.length === 0 ? t('onboarding.subjectRequired') : undefined,
  };
  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setTried(true);
    if (pending || errors.reason || errors.subjects) return;
    setPending(true);
    setFailure(null);
    const { error } = await requireSupabase().rpc('apply_to_contribute', {
      p_reason: reason.trim(),
      p_subjects: chosen,
      p_sample: sample.trim() || null,
    });
    if (error) setFailure(errorKey(error));
    else await queryClient.invalidateQueries({ queryKey: ['account', 'application'] });
    setPending(false);
  }
  const all = subjects.data ?? [];
  return (
    <form
      noValidate
      onSubmit={(event) => void handleSubmit(event)}
      className="space-y-5 surface p-5 sm:p-6"
    >
      {refused}
      <Field
        label={t('contribute.reason')}
        hint={t('contribute.reasonHint')}
        error={tried ? errors.reason : undefined}
      >
        {(props) => (
          <textarea
            {...props}
            dir="auto"
            rows={4}
            maxLength={1000}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            className={cn(controlClass, 'h-auto py-2.5')}
          />
        )}
      </Field>
      <div className="space-y-3">
        <Field label={t('contribute.subjects')} error={tried ? errors.subjects : undefined}>
          {(props) => (
            <Combobox
              {...props}
              disabled={chosen.length >= 10}
              groups={[{ options: all.filter((subject) => !chosen.includes(subject.id)) }]}
              value={null}
              placeholder={t('onboarding.addSubject')}
              searchPlaceholder={t('onboarding.searchSubject')}
              onSelect={(id) => setChosen([...chosen, id])}
            />
          )}
        </Field>
        {chosen.length > 0 ? (
          <ul className="flex flex-wrap gap-2">
            {all
              .filter((subject) => chosen.includes(subject.id))
              .map(({ id, name }) => (
                <li
                  key={id}
                  className="flex items-center rounded-full bg-primary-soft ps-4 font-semibold"
                >
                  <bdi>{name}</bdi>
                  <button
                    type="button"
                    className="grid size-11 place-items-center"
                    aria-label={t('onboarding.removeSubject', { name })}
                    onClick={() => setChosen(chosen.filter((item) => item !== id))}
                  >
                    <X aria-hidden className="size-4" />
                  </button>
                </li>
              ))}
          </ul>
        ) : null}
      </div>
      <TextField
        dir="auto"
        maxLength={300}
        label={t('contribute.sample')}
        hint={t('contribute.sampleHint')}
        value={sample}
        onChange={(event) => setSample(event.target.value)}
      />
      {failure ? <Notice tone="error">{t(failure)}</Notice> : null}
      <Button type="submit" disabled={pending}>
        {pending ? t('common.working') : t('contribute.send')}
      </Button>
    </form>
  );
}
