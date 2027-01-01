import { MessageCircleQuestionMark } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadMore } from '@/components/common/LoadMore';
import { Notice } from '@/components/common/Notice';
import { PageHeader } from '@/components/common/PageHeader';
import { PageLoading } from '@/components/common/PageLoading';
import { ViewTabs } from '@/components/common/ViewTabs';
import { TextField } from '@/components/forms/Field';
import { Button } from '@/components/ui/button';
import { useAdminAction as useAction } from '@/features/admin/api';
import { Failure, ReasonAction, Tag } from '@/features/admin/shared';
import { useAccount } from '@/features/auth/context';
import { TypeBadge } from '@/features/catalogue/TypeBadge';
import { useFormat } from '@/features/files/format';
import { usePageTitle } from '@/hooks/usePageTitle';
import { materialSlug, requestScopes, useRequests, type MaterialRequest } from './api';
import { RequestForm } from './RequestForm';

const tones = { open: 'wait', fulfilled: 'good', closed: 'plain', rejected: 'bad' } as const;

function Actions({ item, admin }: { item: MaterialRequest; admin: boolean }) {
  const { t } = useTranslation();
  const { pending, failure, run } = useAction();
  const [answering, setAnswering] = useState(false);
  const [link, setLink] = useState('');
  const slug = materialSlug(link);
  const resolve = (status: string, note: string | null, material: string | null = null) =>
    run('resolve_request', {
      p_request: item.id,
      p_status: status,
      p_material_slug: material,
      p_note: note,
    });
  return (
    <>
      <div className="mt-4 flex flex-wrap gap-2">
        {answering ? (
          <form
            className="w-full space-y-4 rounded-2xl border p-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (slug) void resolve('fulfilled', null, slug);
            }}
          >
            <TextField
              label={t('requests.answerLink')}
              hint={t('requests.answerHint')}
              dir="ltr"
              value={link}
              onChange={(event) => setLink(event.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={pending || !slug}>
                {t('requests.answer')}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setAnswering(false)}>
                {t('common.cancel')}
              </Button>
            </div>
          </form>
        ) : (
          <Button variant="outline" onClick={() => setAnswering(true)}>
            {t('requests.answer')}
          </Button>
        )}
        {item.mine ? (
          <Button variant="ghost" disabled={pending} onClick={() => void resolve('closed', null)}>
            {t('requests.close')}
          </Button>
        ) : admin ? (
          <ReasonAction
            label={t('requests.reject')}
            explain={t('requests.rejectExplain')}
            required
            disabled={pending}
            onConfirm={(note) => resolve('rejected', note)}
          />
        ) : null}
      </div>
      <Failure failure={failure} />
    </>
  );
}

function RequestItem({ item, admin }: { item: MaterialRequest; admin: boolean }) {
  const { t } = useTranslation();
  const format = useFormat();
  return (
    <li className="surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TypeBadge type={item.material_type} />
        {item.mine || item.status !== 'open' ? (
          <Tag tone={tones[item.status]}>{t(`requests.status.${item.status}`)}</Tag>
        ) : null}
      </div>
      <h2 className="mt-2 font-sans text-lg font-extrabold break-words">
        <bdi>{item.title}</bdi>
      </h2>
      <p className="mt-1 text-muted-foreground">
        <bdi>{item.subject_name}</bdi>, {t('onboarding.semesterNumber', { number: item.semester })}
        {item.exam_year ? `, ${item.exam_year}` : null}
      </p>
      <p className="text-sm text-muted-foreground">
        <bdi>{[item.college_name, item.university_name].filter(Boolean).join(', ')}</bdi>
      </p>
      <p className="text-sm text-muted-foreground">{format.date(item.cursor_at)}</p>
      {item.details ? (
        <p dir="auto" className="mt-3 break-words whitespace-pre-line">
          {item.details}
        </p>
      ) : null}
      {item.resolution_note ? (
        <p dir="auto" className="mt-3 break-words">
          {item.resolution_note}
        </p>
      ) : null}
      {item.material_slug ? (
        <p className="mt-3">
          <Link
            to={`/materials/${item.material_slug}`}
            className="underline underline-offset-4 hover:text-primary"
          >
            <bdi>{item.material_title}</bdi>
          </Link>
        </p>
      ) : null}
      {item.status === 'open' && (item.mine || admin) ? (
        <Actions item={item} admin={admin} />
      ) : null}
    </li>
  );
}

export function RequestsPage() {
  const { t } = useTranslation();
  const admin = useAccount().account_type === 'admin';
  const [params, setParams] = useSearchParams();
  const scope = requestScopes.find((item) => item === params.get('view')) ?? 'open';
  const query = useRequests(scope);
  const items = query.data?.pages.flat() ?? [];
  const [asking, setAsking] = useState(false);
  const [sent, setSent] = useState(false);
  usePageTitle(t('nav.requests'));
  return (
    <div className="max-w-3xl">
      <PageHeader
        title={t('nav.requests')}
        text={t('requests.intro')}
        action={
          asking ? null : (
            <Button
              onClick={() => {
                setAsking(true);
                setSent(false);
              }}
            >
              {t('requests.new')}
            </Button>
          )
        }
      />
      {asking ? (
        <RequestForm
          onClose={() => setAsking(false)}
          onSent={() => {
            setAsking(false);
            setSent(true);
            void setParams({ view: 'mine' });
          }}
        />
      ) : null}
      {sent ? (
        <Notice tone="success" className="mb-5">
          {t('requests.sent')}
        </Notice>
      ) : null}
      <ViewTabs
        label={t('nav.requests')}
        current={scope}
        views={requestScopes.map((value) => ({ value, label: t(`requests.views.${value}`) }))}
      />
      {query.isPending ? (
        <PageLoading />
      ) : items.length === 0 && query.isError ? (
        <EmptyState
          failed
          title={t('catalogue.failedTitle')}
          text={t('errors.generic')}
          action={<Button onClick={() => void query.refetch()}>{t('common.tryAgain')}</Button>}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={MessageCircleQuestionMark}
          title={t('pages.requestsEmpty.title')}
          text={t('pages.requestsEmpty.text')}
        />
      ) : (
        <>
          <ul className="space-y-4">
            {items.map((item) => (
              <RequestItem key={item.id} item={item} admin={admin} />
            ))}
          </ul>
          <LoadMore shown={items.length} query={query} />
        </>
      )}
    </div>
  );
}
