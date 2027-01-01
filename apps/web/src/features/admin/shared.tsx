import type { UseQueryResult } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/common/EmptyState';
import { Notice } from '@/components/common/Notice';
import { PageLoading } from '@/components/common/PageLoading';
import { controlClass, Field } from '@/components/forms/Field';
import { Button } from '@/components/ui/button';
import { usePageTitle } from '@/hooks/usePageTitle';
import { cn } from '@/lib/utils';

export function AdminHeading({ title, text }: { title: string; text?: string }) {
  usePageTitle(title);
  return (
    <div className="mb-5">
      <h1 className="title-page">{title}</h1>
      {text ? <p className="mt-2 text-muted-foreground">{text}</p> : null}
    </div>
  );
}

/** Loading, failed, empty and filled: the same four states on every admin list. */
export function QueryList<T>({
  query,
  emptyTitle,
  emptyText,
  children,
}: {
  query: UseQueryResult<T[]>;
  emptyTitle: string;
  emptyText: string;
  children: (items: T[]) => ReactNode;
}) {
  const { t } = useTranslation();
  if (query.isError) {
    return (
      <EmptyState
        failed
        title={t('catalogue.failedTitle')}
        text={t('errors.generic')}
        action={<Button onClick={() => void query.refetch()}>{t('common.tryAgain')}</Button>}
      />
    );
  }
  if (!query.data) return <PageLoading />;
  if (query.data.length === 0) return <EmptyState title={emptyTitle} text={emptyText} />;
  return children(query.data);
}

const tones = {
  good: 'bg-success-soft text-success',
  wait: 'bg-warning-soft text-warning',
  bad: 'bg-destructive/5 text-destructive',
  plain: 'bg-secondary text-muted-foreground',
};
export function Tag({ tone, children }: { tone: keyof typeof tones; children: ReactNode }) {
  return (
    <span className={cn('rounded-full px-3 py-0.5 text-sm font-semibold', tones[tone])}>
      {children}
    </span>
  );
}

type ReasonActionProps = {
  label: string;
  /** What will happen, shown before the second press. */
  explain: string;
  required?: boolean;
  /** When given, one of these has to be chosen. */
  options?: { value: string; label: string }[];
  disabled?: boolean;
  onConfirm: (note: string, option: string) => Promise<boolean>;
};

/** For anything with consequences: the first press explains, the second one acts. */
export function ReasonAction({
  label,
  explain,
  required = false,
  options,
  disabled = false,
  onConfirm,
}: ReasonActionProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [option, setOption] = useState('');
  if (!open) {
    return (
      <Button variant="outline" disabled={disabled} onClick={() => setOpen(true)}>
        {label}
      </Button>
    );
  }
  const ready = (!required || note.trim() !== '') && (!options || option !== '');
  return (
    <div className="w-full space-y-4 rounded-2xl border p-4">
      <p className="font-medium">{explain}</p>
      {options ? (
        <Field label={t('files.reason')}>
          {(props) => (
            <select
              {...props}
              className={controlClass}
              value={option}
              onChange={(event) => setOption(event.target.value)}
            >
              <option value="">{t('files.chooseReason')}</option>
              {options.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          )}
        </Field>
      ) : null}
      <Field
        label={t(required ? 'files.reason' : 'admin.note')}
        hint={required ? undefined : t('forms.optional')}
      >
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
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={disabled || !ready}
          onClick={() =>
            void onConfirm(note.trim(), option).then((done) => {
              if (!done) return;
              setOpen(false);
              setNote('');
              setOption('');
            })
          }
        >
          {label}
        </Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>
          {t('common.cancel')}
        </Button>
      </div>
    </div>
  );
}

export function Failure({ failure }: { failure: string | null }) {
  const { t } = useTranslation();
  return failure ? (
    <Notice tone="error" className="mt-4">
      {(t as (key: string) => string)(failure)}
    </Notice>
  ) : null;
}
