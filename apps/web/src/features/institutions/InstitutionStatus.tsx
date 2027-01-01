import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Notice } from '@/components/common/Notice';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import type { Institution } from '@/features/auth/api';
import { InstitutionForm } from './InstitutionForm';

/** In place of the upload form until an admin has confirmed the institution. */
export function InstitutionStatus({ institution }: { institution: Institution }) {
  const { t } = useTranslation();
  const { status, review_note } = institution;
  const [editing, setEditing] = useState(false);
  const waiting = status === 'pending';
  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader
        title={waiting ? t('institutions.pendingTitle') : t('files.noAccessTitle')}
        text={<bdi>{institution.name}</bdi>}
      />
      {status === 'rejected' || status === 'revoked' ? (
        <Notice tone="warning">
          {t(`institutions.${status}`)}
          {review_note ? <bdi className="mt-1 block font-semibold">{review_note}</bdi> : null}
        </Notice>
      ) : (
        <p>{t('institutions.pendingText')}</p>
      )}
      {waiting && !editing ? (
        <Button variant="outline" onClick={() => setEditing(true)}>
          {t('institutions.change')}
        </Button>
      ) : (
        <div className="surface p-5 sm:p-7">
          <InstitutionForm saved={institution} onSaved={() => setEditing(false)} />
        </div>
      )}
    </div>
  );
}
