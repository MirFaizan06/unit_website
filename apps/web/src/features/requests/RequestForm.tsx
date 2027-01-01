import { useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Notice } from '@/components/common/Notice';
import { controlClass, Field, TextField } from '@/components/forms/Field';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import { useAdminAction as useAction } from '@/features/admin/api';
import { useAccount } from '@/features/auth/context';
import { materialTypes, type MaterialType } from '@/features/catalogue/api';
import { FIRST_YEAR } from '@/features/catalogue/filters';
import { useSubjects } from '@/features/taxonomy/api';
import { collegeColumns, emptyPlace, placeFromSaved } from '@/features/taxonomy/place';
import { PlacePicker } from '@/features/taxonomy/PlacePicker';
import { cn } from '@/lib/utils';
import { useSuggestions } from './api';

export function RequestForm({ onClose, onSent }: { onClose: () => void; onSent: () => void }) {
  const { t } = useTranslation();
  const { student } = useAccount();
  const subjects = useSubjects();
  const [title, setTitle] = useState('');
  const [type, setType] = useState<MaterialType | ''>('');
  const [place, setPlace] = useState(() => (student ? placeFromSaved(student) : emptyPlace));
  const [subjectId, setSubjectId] = useState<string | null>(null);
  const [semester, setSemester] = useState<number | null>(student?.semester ?? null);
  const [year, setYear] = useState('');
  const [details, setDetails] = useState('');
  const [tried, setTried] = useState(false);
  const { pending, failure, run } = useAction();
  const known = useSuggestions(place.universityId, subjectId, semester).data;

  const required = t('forms.required');
  const yearNumber = year.trim() === '' ? null : Number(year);
  const errors = {
    title: title.trim().length < 3 ? t('files.titleRequired') : undefined,
    type: type ? undefined : required,
    university: place.universityId ? undefined : required,
    college: place.college || !place.universityId ? undefined : t('files.collegeRequired'),
    subject: subjectId ? undefined : required,
    semester: semester ? undefined : required,
    year:
      yearNumber !== null &&
      !(
        Number.isInteger(yearNumber) &&
        yearNumber >= FIRST_YEAR &&
        yearNumber <= new Date().getFullYear() + 1
      )
        ? t('files.yearInvalid')
        : undefined,
  };
  const valid = !Object.values(errors).some(Boolean);
  const shown: Partial<typeof errors> = tried ? errors : {};

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setTried(true);
    if (!valid) return;
    const sent = await run('create_request', {
      p_details: {
        title: title.trim(),
        material_type: type,
        university_id: place.universityId,
        ...collegeColumns(place),
        subject_id: subjectId,
        semester,
        exam_year: yearNumber,
        details: details.trim(),
      },
    });
    if (sent) onSent();
  }

  return (
    <form
      noValidate
      onSubmit={(event) => void handleSubmit(event)}
      className="mb-6 space-y-6 surface p-5 sm:p-6"
    >
      <h2 className="text-2xl font-extrabold">{t('requests.new')}</h2>
      <Field label={t('catalogue.type')} error={shown.type}>
        {(props) => (
          <select
            {...props}
            className={controlClass}
            value={type}
            onChange={(event) => setType(event.target.value as MaterialType | '')}
          >
            <option value="">{t('files.chooseType')}</option>
            {materialTypes.map((item) => (
              <option key={item} value={item}>
                {t(`types.${item}`)}
              </option>
            ))}
          </select>
        )}
      </Field>
      <PlacePicker value={place} onChange={setPlace} errors={shown} />
      <div className="grid gap-6 sm:grid-cols-2">
        <Field label={t('catalogue.subject')} error={shown.subject}>
          {(props) => (
            <Combobox
              {...props}
              groups={[{ options: subjects.data ?? [] }]}
              value={subjectId}
              placeholder={t('onboarding.chooseSubject')}
              searchPlaceholder={t('onboarding.searchSubject')}
              onSelect={setSubjectId}
            />
          )}
        </Field>
        <Field label={t('onboarding.semester')} error={shown.semester}>
          {(props) => (
            <select
              {...props}
              className={controlClass}
              value={semester ?? ''}
              onChange={(event) => setSemester(Number(event.target.value) || null)}
            >
              <option value="">{t('files.chooseSemester')}</option>
              {Array.from({ length: 10 }, (_, index) => index + 1).map((number) => (
                <option key={number} value={number}>
                  {t('onboarding.semesterNumber', { number })}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      {known && known.materials.length > 0 ? (
        <div className="rounded-2xl border p-4">
          <p className="font-medium">{t('requests.alreadyHere')}</p>
          <ul className="mt-2 space-y-1">
            {known.materials.map((item) => (
              <li key={item.slug}>
                <Link
                  to={`/materials/${item.slug}`}
                  className="underline underline-offset-4 hover:text-primary"
                >
                  <bdi>{item.title}</bdi>
                </Link>
                <span className="text-sm text-muted-foreground">
                  {', '}
                  {t(`types.${item.material_type}`)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {known && known.requests.length > 0 ? (
        <div className="rounded-2xl border p-4">
          <p className="font-medium">{t('requests.alreadyAsked')}</p>
          <ul className="mt-2 space-y-1">
            {known.requests.map((item, index) => (
              <li key={index}>
                <bdi>{item.title}</bdi>
                <span className="text-sm text-muted-foreground">
                  {', '}
                  {t(`types.${item.material_type}`)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <TextField
        label={t('requests.title')}
        hint={t('requests.titleHint')}
        dir="auto"
        maxLength={200}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        error={shown.title}
      />
      <TextField
        label={t('catalogue.year')}
        hint={t('forms.optional')}
        inputMode="numeric"
        maxLength={4}
        value={year}
        onChange={(event) => setYear(event.target.value)}
        error={shown.year}
      />
      <Field label={t('requests.details')} hint={t('requests.detailsHint')}>
        {(props) => (
          <textarea
            {...props}
            dir="auto"
            rows={3}
            maxLength={500}
            value={details}
            onChange={(event) => setDetails(event.target.value)}
            className={cn(controlClass, 'h-auto py-2.5')}
          />
        )}
      </Field>
      {tried && !valid ? <Notice tone="error">{t('forms.fixErrors')}</Notice> : null}
      {failure ? <Notice tone="error">{t(failure)}</Notice> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          {t(pending ? 'common.working' : 'requests.send')}
        </Button>
        <Button type="button" variant="ghost" onClick={onClose}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  );
}
