import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/common/EmptyState';
import { Notice } from '@/components/common/Notice';
import { PageLoading } from '@/components/common/PageLoading';
import { controlClass, Field } from '@/components/forms/Field';
import { Button } from '@/components/ui/button';
import { errorKey } from '@/features/auth/errors';
import { TypeBadge } from '@/features/catalogue/TypeBadge';
import { usePageTitle } from '@/hooks/usePageTitle';
import { Select } from '@/components/ui/select';
import {
  fetchReviewFile,
  reviewMaterial,
  reviewReasons,
  useReviewQueue,
  type ReviewReason,
  type WaitingMaterial,
} from './api';
import { useFormat } from './format';

function ReviewItem({ item, onDone }: { item: WaitingMaterial; onDone: (text: string) => void }) {
  const { t } = useTranslation();
  const format = useFormat();
  const queryClient = useQueryClient();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState<ReviewReason | ''>('');
  const [note, setNote] = useState('');
  const [opened, setOpened] = useState(false);
  const [blockedUrl, setBlockedUrl] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<ReturnType<typeof errorKey> | null>(null);

  async function run(action: () => Promise<void>) {
    setPending(true);
    setFailure(null);
    try {
      await action();
    } catch (error) {
      setFailure(errorKey(error));
    } finally {
      setPending(false);
    }
  }
  const openFile = () => {
    // Opened straight from the click, or the browser would block it as a pop-up.
    const tab = window.open('', '_blank');
    if (tab) tab.opener = null;
    void run(async () => {
      try {
        const url = await fetchReviewFile(item.id);
        if (tab) {
          tab.location.replace(url);
          setOpened(true);
        } else setBlockedUrl(url);
      } catch (error) {
        tab?.close();
        throw error;
      }
    });
  };
  const decide = (decision: 'approve' | 'reject') =>
    run(async () => {
      await reviewMaterial(item.id, decision, reason || null, note.trim());
      onDone(
        t(decision === 'approve' ? 'files.approved' : 'files.rejected', { title: item.title }),
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['account', 'review-queue'] }),
        queryClient.invalidateQueries({ queryKey: ['account', 'submissions'] }),
        queryClient.invalidateQueries({ queryKey: ['materials'] }),
      ]);
    });

  const rows: [string, string | null][] = [
    [t('place.university'), item.university_name],
    [t('place.college'), item.college_name ?? t('catalogue.wholeUniversity')],
    [t('catalogue.subject'), item.subject_name],
    [t('onboarding.semester'), t('onboarding.semesterNumber', { number: item.semester })],
    [t('catalogue.year'), [item.exam_session, item.exam_year].filter(Boolean).join(' ')],
    [t('catalogue.paperCode'), item.paper_code],
    [t('files.source'), item.provenance_note],
    [t('files.description'), item.description],
    [t('catalogue.sharedBy'), item.uploader_display],
    [t('files.sentOn'), format.date(item.created_at)],
    [t('catalogue.file'), format.size(item.file_size_bytes)],
  ];
  return (
    <article className="surface p-5 sm:p-6">
      <TypeBadge type={item.material_type} />
      <h2 className="mt-1 font-sans text-xl leading-snug font-bold break-words">
        <bdi>{item.title}</bdi>
      </h2>
      <dl className="mt-4 grid gap-x-8 gap-y-2 sm:grid-cols-2">
        {rows
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label} className="grid grid-cols-[7rem_minmax(0,1fr)] gap-3">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="break-words">
                <bdi>{value}</bdi>
              </dd>
            </div>
          ))}
      </dl>
      <div className="mt-5 flex flex-wrap gap-2">
        {blockedUrl ? (
          <Button asChild variant="outline">
            <a
              href={blockedUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                setOpened(true);
                // The link works for two minutes only, so the next press asks for a new one.
                setTimeout(() => setBlockedUrl(null));
              }}
            >
              {t('files.openFile')}
            </a>
          </Button>
        ) : (
          <Button variant="outline" disabled={pending} onClick={openFile}>
            {t('files.openFile')}
          </Button>
        )}
        <Button disabled={pending || !opened} onClick={() => void decide('approve')}>
          {t('files.approve')}
        </Button>
        <Button
          variant="ghost"
          disabled={pending}
          aria-expanded={rejecting}
          onClick={() => setRejecting(!rejecting)}
        >
          {t('files.reject')}
        </Button>
      </div>
      {opened ? null : (
        <p role="status" className="mt-2 text-sm text-muted-foreground">
          {t(blockedUrl ? 'files.popupBlocked' : 'files.openFirst')}
        </p>
      )}
      {rejecting ? (
        <div className="mt-5 grid gap-4 border-t pt-5 sm:grid-cols-2">
          <Field label={t('files.reason')} hint={t('files.reasonHint')}>
            {(props) => (
              <Select
                {...props}
                groups={[
                  {
                    options: reviewReasons.map((item) => ({
                      id: item,
                      name: t(`files.reasons.${item}`),
                    })),
                  },
                ]}
                value={reason}
                onSelect={(id) => setReason(id as ReviewReason | '')}
                placeholder={t('files.chooseReason')}
              />
            )}
          </Field>
          <Field label={t('files.note')} hint={t('forms.optional')}>
            {(props) => (
              <input
                {...props}
                dir="auto"
                maxLength={500}
                className={controlClass}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            )}
          </Field>
          <Button
            className="justify-self-start"
            disabled={pending || !reason}
            onClick={() => void decide('reject')}
          >
            {t('files.confirmReject')}
          </Button>
        </div>
      ) : null}
      {failure ? (
        <Notice tone="error" className="mt-4">
          {t(failure)}
        </Notice>
      ) : null}
    </article>
  );
}

export function ReviewPage() {
  const { t } = useTranslation();
  const queue = useReviewQueue();
  const [done, setDone] = useState<string | null>(null);
  usePageTitle(t('nav.review'));
  return (
    <div className="space-y-5">
      <div>
        <h1 className="title-page">{t('nav.review')}</h1>
        <p className="mt-2 text-muted-foreground">{t('files.reviewIntro')}</p>
      </div>
      {done ? <Notice tone="success">{done}</Notice> : null}
      {queue.isError ? (
        <EmptyState
          failed
          title={t('catalogue.failedTitle')}
          text={t('errors.generic')}
          action={<Button onClick={() => void queue.refetch()}>{t('common.tryAgain')}</Button>}
        />
      ) : !queue.data ? (
        <PageLoading />
      ) : queue.data.length === 0 ? (
        <EmptyState title={t('files.queueEmptyTitle')} text={t('files.queueEmptyText')} />
      ) : (
        queue.data.map((item) => <ReviewItem key={item.id} item={item} onDone={setDone} />)
      )}
    </div>
  );
}
