import { useQueryClient } from '@tanstack/react-query';
import { useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Notice } from '@/components/common/Notice';
import { controlClass, Field, TextField } from '@/components/forms/Field';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import type { Institution } from '@/features/auth/api';
import { errorKey } from '@/features/auth/errors';
import type { MaterialType } from '@/features/catalogue/api';
import { isPractice } from '@/features/catalogue/TypeBadge';
import { useSubjects } from '@/features/taxonomy/api';
import { emptyPlace, placeFromSaved, type Place } from '@/features/taxonomy/place';
import { PlacePicker } from '@/features/taxonomy/PlacePicker';
import { cn } from '@/lib/utils';
import { uploadMaterial } from './api';
import { useFormat } from './format';

const firstYear = 1950;
const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim();

type UploadFormProps = {
  types: MaterialType[];
  maxBytes: number;
  /** When given, everything is uploaded for this place and it cannot be changed. */
  institution?: Institution | null;
};

export function UploadForm({ types, maxBytes, institution = null }: UploadFormProps) {
  const { t } = useTranslation();
  const format = useFormat();
  const queryClient = useQueryClient();
  const subjects = useSubjects();
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [type, setType] = useState<MaterialType | ''>(types.length === 1 ? (types[0] ?? '') : '');
  const [place, setPlace] = useState<Place>(
    institution?.university_id
      ? placeFromSaved({ ...institution, university_id: institution.university_id })
      : emptyPlace,
  );
  const [subjectId, setSubjectId] = useState<string | null>(null);
  const [semester, setSemester] = useState<number | null>(null);
  const [year, setYear] = useState('');
  const [permission, setPermission] = useState(false);
  const [tried, setTried] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [failure, setFailure] = useState<ReturnType<typeof errorKey> | null>(null);
  const [sent, setSent] = useState(false);

  const required = t('forms.required');
  const lastYear = new Date().getFullYear() + 1;
  const yearNumber = year.trim() === '' ? null : Number(year);
  const errors = {
    file: !file
      ? t('files.fileRequired')
      : file.type !== 'application/pdf'
        ? t('errors.fileType')
        : file.size > maxBytes || file.size === 0
          ? t('errors.fileSize')
          : undefined,
    title: title.trim().length < 3 ? t('files.titleRequired') : undefined,
    type: type ? undefined : required,
    university: place.universityId ? undefined : required,
    college: place.college || !place.universityId ? undefined : t('files.collegeRequired'),
    subject: subjectId ? undefined : required,
    semester: semester ? undefined : required,
    year:
      yearNumber !== null &&
      !(Number.isInteger(yearNumber) && yearNumber >= firstYear && yearNumber <= lastYear)
        ? t('files.yearInvalid')
        : undefined,
    permission: permission ? undefined : t('onboarding.termsRequired'),
  };
  const valid = !Object.values(errors).some(Boolean);
  const shown: Partial<typeof errors> = tried ? errors : {};
  const pending = progress !== null;

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setTried(true);
    setSent(false);
    setFailure(null);
    if (!valid || !file || !type || !place.universityId || !subjectId || !semester) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    setProgress(0);
    try {
      await uploadMaterial(
        file,
        {
          title: title.trim(),
          description: text(values, 'description'),
          material_type: type,
          university_id: place.universityId,
          college_id: place.college?.kind === 'listed' ? place.college.id : null,
          subject_id: subjectId,
          semester,
          exam_year: yearNumber,
          exam_session: text(values, 'session'),
          paper_code: text(values, 'paperCode'),
          provenance_note: text(values, 'source'),
          permission_confirmed: permission,
        },
        setProgress,
      );
      // Place and semester stay, since people often share several files for one course.
      form.reset();
      setFile(null);
      setTitle('');
      setYear('');
      setPermission(false);
      setTried(false);
      setSent(true);
      await queryClient.invalidateQueries({ queryKey: ['account', 'submissions'] });
    } catch (error) {
      setFailure(errorKey(error));
    } finally {
      setProgress(null);
    }
  }

  return (
    <form noValidate onSubmit={(event) => void handleSubmit(event)} className="space-y-6">
      <Field
        label={t('files.file')}
        hint={t('files.fileHint', { size: format.size(maxBytes) })}
        error={shown.file}
      >
        {(props) => (
          <input
            {...props}
            type="file"
            accept="application/pdf"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            className="block w-full rounded-xl border border-input bg-card p-2 text-base file:me-3 file:h-9 file:rounded-md file:border-0 file:bg-primary-soft file:px-4 file:font-semibold file:text-foreground aria-invalid:border-destructive"
          />
        )}
      </Field>
      <TextField
        label={t('files.title')}
        hint={t('files.titleHint')}
        dir="auto"
        maxLength={200}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        error={shown.title}
      />
      <Field label={t('catalogue.type')} error={shown.type}>
        {(props) => (
          <select
            {...props}
            className={controlClass}
            value={type}
            onChange={(event) => setType(event.target.value as MaterialType | '')}
          >
            <option value="">{t('files.chooseType')}</option>
            {types.map((item) => (
              <option key={item} value={item}>
                {t(`types.${item}`)}
              </option>
            ))}
          </select>
        )}
      </Field>
      {type && isPractice(type) ? (
        <Notice tone="warning">{t('catalogue.practiceNote')}</Notice>
      ) : null}
      {institution ? (
        <p className="rounded-xl bg-primary-soft px-4 py-3">
          <span className="block text-sm text-muted-foreground">{t('institutions.uploadAs')}</span>
          <bdi className="font-bold">{institution.name}</bdi>
        </p>
      ) : (
        <PlacePicker
          value={place}
          onChange={setPlace}
          errors={shown}
          allowTyped={false}
          campusLabel={t('catalogue.wholeUniversity')}
        />
      )}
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
        <TextField
          label={t('catalogue.year')}
          hint={t('forms.optional')}
          inputMode="numeric"
          maxLength={4}
          value={year}
          onChange={(event) => setYear(event.target.value)}
          error={shown.year}
        />
        <TextField
          name="session"
          label={t('files.session')}
          hint={t('forms.optional')}
          dir="auto"
          maxLength={60}
        />
        <TextField
          name="paperCode"
          label={t('catalogue.paperCode')}
          hint={t('forms.optional')}
          dir="auto"
          maxLength={40}
        />
        <TextField
          name="source"
          label={t('files.source')}
          hint={t('files.sourceHint')}
          dir="auto"
          maxLength={500}
        />
      </div>
      <Field label={t('files.description')} hint={t('forms.optional')}>
        {(props) => (
          <textarea
            {...props}
            name="description"
            dir="auto"
            rows={3}
            maxLength={1000}
            className={cn(controlClass, 'h-auto py-2.5')}
          />
        )}
      </Field>
      <div>
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            className="mt-1 size-5 shrink-0 accent-primary"
            checked={permission}
            aria-invalid={Boolean(shown.permission)}
            aria-describedby={shown.permission ? 'permission-error' : undefined}
            onChange={(event) => setPermission(event.target.checked)}
          />
          <span>{t('files.permission')}</span>
        </label>
        {shown.permission ? (
          <p id="permission-error" className="mt-1.5 text-sm text-destructive">
            {shown.permission}
          </p>
        ) : null}
      </div>
      {tried && !valid ? <Notice tone="error">{t('forms.fixErrors')}</Notice> : null}
      {failure ? <Notice tone="error">{t(failure)}</Notice> : null}
      {sent ? <Notice tone="success">{t('files.sent')}</Notice> : null}
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" size="lg" disabled={pending} className="w-full">
          {pending ? t('files.uploading') : t('files.submit')}
        </Button>
        {pending ? (
          <div className="flex min-w-48 flex-1 items-center gap-3">
            <progress
              className="h-2 flex-1 accent-primary"
              value={progress}
              max={1}
              aria-label={t('files.uploading')}
            />
            <span className="text-sm text-muted-foreground">{format.percent(progress)}</span>
          </div>
        ) : null}
      </div>
    </form>
  );
}
