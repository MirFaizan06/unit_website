import { useDeferredValue, useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { controlClass, Field, TextField } from '@/components/forms/Field';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import { TypeBadge } from '@/features/catalogue/TypeBadge';
import { reviewReasons } from '@/features/files/api';
import { useSubjects } from '@/features/taxonomy/api';
import type { Place } from '@/features/taxonomy/place';
import { PlacePicker } from '@/features/taxonomy/PlacePicker';
import { cn } from '@/lib/utils';
import {
  materialStatuses,
  useAdminAction,
  useAdminMaterials,
  type AdminMaterial,
  type MaterialStatus,
} from './api';
import { AdminHeading, Failure, QueryList, ReasonAction, Tag } from './shared';

const tones = {
  draft: 'plain',
  pending_review: 'wait',
  published: 'good',
  rejected: 'bad',
  hidden: 'plain',
  removed: 'bad',
} as const;

function EditForm({ item, onClose }: { item: AdminMaterial; onClose: () => void }) {
  const { t } = useTranslation();
  const subjects = useSubjects();
  const { pending, failure, run } = useAdminAction();
  const [place, setPlace] = useState<Place>({
    universityId: item.university_id,
    college: item.college_id ? { kind: 'listed', id: item.college_id } : { kind: 'campus' },
  });
  const [subjectId, setSubjectId] = useState(item.subject_id);

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '').trim();
    const done = await run('admin_update_material', {
      p_material: item.id,
      p_changes: {
        title: text('title'),
        description: text('description'),
        university_id: place.universityId,
        college_id: place.college?.kind === 'listed' ? place.college.id : null,
        subject_id: subjectId,
        semester: Number(text('semester')),
        exam_year: text('year') || null,
        exam_session: text('session'),
        paper_code: text('code'),
        source_checked: form.get('checked') === 'on',
      },
    });
    if (done) onClose();
  }
  return (
    <form
      noValidate
      onSubmit={(event) => void handleSubmit(event)}
      className="mt-4 space-y-5 border-t pt-5"
    >
      <TextField
        name="title"
        dir="auto"
        maxLength={200}
        label={t('files.title')}
        defaultValue={item.title}
      />
      <PlacePicker
        value={place}
        onChange={setPlace}
        allowTyped={false}
        campusLabel={t('catalogue.wholeUniversity')}
        errors={{ college: place.college ? undefined : t('files.collegeRequired') }}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t('catalogue.subject')}>
          {(props) => (
            <Combobox
              {...props}
              groups={[{ options: subjects.data ?? [] }]}
              value={subjectId}
              valueLabel={item.subject_name}
              placeholder={t('onboarding.chooseSubject')}
              searchPlaceholder={t('onboarding.searchSubject')}
              onSelect={setSubjectId}
            />
          )}
        </Field>
        <Field label={t('onboarding.semester')}>
          {(props) => (
            <select
              {...props}
              name="semester"
              className={controlClass}
              defaultValue={item.semester}
            >
              {Array.from({ length: 10 }, (_, index) => index + 1).map((number) => (
                <option key={number} value={number}>
                  {t('onboarding.semesterNumber', { number })}
                </option>
              ))}
            </select>
          )}
        </Field>
        <TextField
          name="year"
          inputMode="numeric"
          maxLength={4}
          label={t('catalogue.year')}
          defaultValue={item.exam_year ?? ''}
        />
        <TextField
          name="session"
          dir="auto"
          maxLength={60}
          label={t('files.session')}
          defaultValue={item.exam_session ?? ''}
        />
        <TextField
          name="code"
          dir="auto"
          maxLength={40}
          label={t('catalogue.paperCode')}
          defaultValue={item.paper_code ?? ''}
        />
      </div>
      <Field label={t('files.description')}>
        {(props) => (
          <textarea
            {...props}
            name="description"
            dir="auto"
            rows={3}
            maxLength={1000}
            defaultValue={item.description ?? ''}
            className={cn(controlClass, 'h-auto py-2.5')}
          />
        )}
      </Field>
      {item.provenance_status === 'team_created' ? null : (
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            name="checked"
            className="size-5 accent-primary"
            defaultChecked={item.provenance_status === 'source_checked'}
          />
          {t('admin.sourceChecked')}
        </label>
      )}
      <Failure failure={failure} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending || !place.college}>
          {pending ? t('common.working') : t('common.save')}
        </Button>
        <Button type="button" variant="ghost" onClick={onClose}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  );
}

function MaterialItem({ item }: { item: AdminMaterial }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const { pending, failure, run } = useAdminAction();
  const reasons = reviewReasons.map((value) => ({ value, label: t(`files.reasons.${value}`) }));
  const change = (decision: 'hide' | 'remove' | 'restore') => (
    <ReasonAction
      key={decision}
      label={t(`admin.materialChanges.${decision}`)}
      explain={t(`admin.explain.${decision}`)}
      disabled={pending}
      {...(decision !== 'restore' && { options: reasons })}
      onConfirm={(note, reason) =>
        run('review_material', {
          p_material: item.id,
          p_decision: decision,
          p_reason: reason || null,
          p_note: note || null,
        })
      }
    />
  );
  return (
    <li className="surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <TypeBadge type={item.material_type} />
          <h2 className="font-sans text-lg font-extrabold break-words">
            {item.status === 'published' ? (
              <Link to={`/materials/${item.slug}`} className="underline-offset-4 hover:underline">
                <bdi>{item.title}</bdi>
              </Link>
            ) : (
              <bdi>{item.title}</bdi>
            )}
          </h2>
          <p className="text-sm text-muted-foreground">
            <bdi>{item.subject_name}</bdi>, <bdi>{item.university_name}</bdi>,{' '}
            {t('onboarding.semesterNumber', { number: item.semester })}
          </p>
          {item.review_reason ? (
            <p className="mt-1 text-sm">{t(`files.reasons.${item.review_reason}`)}</p>
          ) : null}
        </div>
        <Tag tone={tones[item.status]}>{t(`files.status.${item.status}`)}</Tag>
      </div>
      {editing ? (
        <EditForm item={item} onClose={() => setEditing(false)} />
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setEditing(true)}>
            {t('admin.correct')}
          </Button>
          {item.status === 'published' ? change('hide') : null}
          {item.status === 'published' || item.status === 'hidden' ? change('remove') : null}
          {item.status === 'hidden' || item.status === 'removed' ? change('restore') : null}
        </div>
      )}
      <Failure failure={failure} />
    </li>
  );
}

export function MaterialsPage() {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<MaterialStatus | ''>('');
  const materials = useAdminMaterials(useDeferredValue(search.trim()), status);
  return (
    <>
      <AdminHeading title={t('admin.materials')} />
      <div className="mb-5 grid gap-4 sm:grid-cols-[minmax(0,1fr)_16rem]">
        <TextField
          type="search"
          dir="auto"
          label={t('admin.findMaterial')}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <Field label={t('admin.show')}>
          {(props) => (
            <select
              {...props}
              className={controlClass}
              value={status}
              onChange={(event) => setStatus(event.target.value as MaterialStatus | '')}
            >
              <option value="">{t('admin.filters.all')}</option>
              {materialStatuses.map((item) => (
                <option key={item} value={item}>
                  {t(`files.status.${item}`)}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <QueryList
        query={materials}
        emptyTitle={t('catalogue.noMatchTitle')}
        emptyText={t('catalogue.noMatchText')}
      >
        {(items) => (
          <ul className="space-y-4">
            {items.map((item) => (
              <MaterialItem key={item.id} item={item} />
            ))}
          </ul>
        )}
      </QueryList>
    </>
  );
}
