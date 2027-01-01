import { X } from 'lucide-react';
import { useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Notice } from '@/components/common/Notice';
import { controlClass, Field } from '@/components/forms/Field';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import type { Account } from '@/features/auth/api';
import { useSubjects } from '@/features/taxonomy/api';
import { emptyPlace, placeFromSaved, type Place } from '@/features/taxonomy/place';
import { PlacePicker } from '@/features/taxonomy/PlacePicker';
import { cn } from '@/lib/utils';
import { saveTeacherProfile } from './api';
import { TermsCheckbox } from './TermsCheckbox';
import { useSave } from './useSave';

const MAX_PLACES = 5;
type Row = { key: string; place: Place; subjectIds: string[] };
const newRow = (): Row => ({ key: crypto.randomUUID(), place: emptyPlace, subjectIds: [] });

type TeacherFormProps = { saved: Account['teacher']; onSaved?: () => void };

export function TeacherForm({ saved, onSaved }: TeacherFormProps) {
  const { t } = useTranslation();
  const [rows, setRows] = useState<Row[]>(() =>
    saved && saved.places.length > 0
      ? saved.places.map((item) => ({
          key: crypto.randomUUID(),
          place: placeFromSaved(item),
          subjectIds: item.subject_ids,
        }))
      : [newRow()],
  );
  const [bio, setBio] = useState(saved?.bio ?? '');
  const [terms, setTerms] = useState(false);
  const [tried, setTried] = useState(false);
  const { pending, failure, save } = useSave();
  const subjects = useSubjects();
  const subjectName = (id: string) => subjects.data?.find((subject) => subject.id === id)?.name;

  const update = (key: string, changes: Partial<Row>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...changes } : row)));

  const rowErrors = (row: Row) => ({
    university: row.place.universityId ? undefined : t('forms.required'),
    college: row.place.college || !row.place.universityId ? undefined : t('place.collegeRequired'),
    subjects: row.subjectIds.length > 0 ? undefined : t('onboarding.subjectRequired'),
  });
  const termsError = saved || terms ? undefined : t('onboarding.termsRequired');
  const valid = !termsError && rows.every((row) => !Object.values(rowErrors(row)).some(Boolean));

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setTried(true);
    if (!valid) return;
    void save(() => saveTeacherProfile({ places: rows, bio, acceptTerms: terms }), onSaved);
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-6">
      {rows.map((row, index) => {
        const errors = tried ? rowErrors(row) : null;
        return (
          <fieldset key={row.key} className={cn('space-y-5', index > 0 && 'border-t pt-6')}>
            <legend className="sr-only">
              {t('onboarding.placeNumber', { number: index + 1 })}
            </legend>
            {rows.length > 1 ? (
              <div className="flex items-center justify-between">
                <h2 aria-hidden className="text-lg font-extrabold">
                  {t('onboarding.placeNumber', { number: index + 1 })}
                </h2>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setRows((current) => current.filter((item) => item.key !== row.key))
                  }
                >
                  {t('onboarding.removePlace')}
                </Button>
              </div>
            ) : null}
            <PlacePicker
              value={row.place}
              onChange={(place) => update(row.key, { place })}
              errors={errors ?? {}}
            />
            <Field label={t('onboarding.teachSubjects')} error={errors?.subjects}>
              {(props) => (
                <Combobox
                  {...props}
                  groups={[
                    {
                      options: (subjects.data ?? []).filter(
                        (subject) => !row.subjectIds.includes(subject.id),
                      ),
                    },
                  ]}
                  value={null}
                  placeholder={t('onboarding.addSubject')}
                  searchPlaceholder={t('onboarding.searchSubject')}
                  disabled={row.subjectIds.length >= 15}
                  onSelect={(id) => update(row.key, { subjectIds: [...row.subjectIds, id] })}
                />
              )}
            </Field>
            {row.subjectIds.length > 0 ? (
              <ul className="flex flex-wrap gap-2">
                {row.subjectIds.map((id) => (
                  <li
                    key={id}
                    className="flex items-center gap-1 rounded-full bg-primary-soft ps-4 font-semibold"
                  >
                    <bdi>{subjectName(id) ?? t('common.loading')}</bdi>
                    <button
                      type="button"
                      aria-label={t('onboarding.removeSubject', { name: subjectName(id) ?? '' })}
                      className="flex size-9 items-center justify-center rounded-full hover:text-primary"
                      onClick={() =>
                        update(row.key, {
                          subjectIds: row.subjectIds.filter((item) => item !== id),
                        })
                      }
                    >
                      <X aria-hidden className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </fieldset>
        );
      })}
      {rows.length < MAX_PLACES ? (
        <Button
          type="button"
          variant="outline"
          onClick={() => setRows((current) => [...current, newRow()])}
        >
          {t('onboarding.addPlace')}
        </Button>
      ) : null}
      <Field label={t('onboarding.teacherBio')} hint={t('forms.optional')}>
        {(props) => (
          <textarea
            {...props}
            dir="auto"
            rows={3}
            maxLength={500}
            value={bio}
            onChange={(event) => setBio(event.target.value)}
            className={cn(controlClass, 'h-auto py-2.5')}
          />
        )}
      </Field>
      {saved ? null : (
        <TermsCheckbox checked={terms} onChange={setTerms} error={tried ? termsError : undefined} />
      )}
      {tried && !valid ? <Notice tone="error">{t('forms.fixErrors')}</Notice> : null}
      {failure ? <Notice tone="error">{t(failure)}</Notice> : null}
      <Button type="submit" size="lg" disabled={pending} className="w-full">
        {pending ? t('common.working') : t(saved ? 'common.save' : 'onboarding.finish')}
      </Button>
    </form>
  );
}
