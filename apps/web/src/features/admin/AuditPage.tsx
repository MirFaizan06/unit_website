import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { useFormat } from '@/features/files/format';
import { i18n } from '@/i18n';
import { useMessage } from '@/i18n/useMessage';
import { useAudit, type AuditEntry } from './api';
import { AdminHeading, QueryList } from './shared';

export function AuditList({ entries }: { entries: AuditEntry[] }) {
  const { t } = useTranslation();
  const message = useMessage();
  const format = useFormat();
  const reasonText = (reason: string) => {
    const key = `files.reasons.${reason}`;
    return i18n.exists(key) ? message(key) : reason;
  };
  return (
    <ul className="divide-y surface px-5">
      {entries.map(({ id, admin, action, metadata, created_at }) => (
        <li key={id} className="py-3">
          <p>
            <span className="font-medium">
              {message(`admin.actions.${action.replace('.', '_')}`) ?? action}
            </span>
            {metadata.name ? (
              <>
                {': '}
                <bdi>{message(`badges.names.${metadata.name}`) ?? metadata.name}</bdi>
              </>
            ) : null}
          </p>
          {metadata.reason ? (
            <p className="text-sm">
              <bdi>{reasonText(metadata.reason)}</bdi>
            </p>
          ) : null}
          {metadata.changes ? (
            <p className="text-sm">
              {t('admin.changed')} <bdi>{Object.keys(metadata.changes).join(', ')}</bdi>
            </p>
          ) : null}
          <p className="mt-0.5 text-sm text-muted-foreground">
            <bdi>{admin ?? t('admin.setup')}</bdi>, {format.dateTime(created_at)}
          </p>
        </li>
      ))}
    </ul>
  );
}

export function AuditPage() {
  const { t } = useTranslation();
  // Where each earlier page began, so "newer" can step back.
  const [pages, setPages] = useState<(string | null)[]>([null]);
  const query = useAudit(pages.at(-1) ?? null);
  const last = query.data?.at(-1);
  return (
    <>
      <AdminHeading title={t('admin.log')} text={t('admin.logText')} />
      <QueryList query={query} emptyTitle={t('admin.emptyTitle')} emptyText={t('admin.logEmpty')}>
        {(entries) => <AuditList entries={entries} />}
      </QueryList>
      <div className="mt-5 flex gap-2">
        {pages.length > 1 ? (
          <Button variant="outline" onClick={() => setPages(pages.slice(0, -1))}>
            {t('admin.newer')}
          </Button>
        ) : null}
        {last && query.data?.length === 50 ? (
          <Button variant="outline" onClick={() => setPages([...pages, last.created_at])}>
            {t('admin.older')}
          </Button>
        ) : null}
      </div>
    </>
  );
}
