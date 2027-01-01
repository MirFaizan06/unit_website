import { useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Notice } from '@/components/common/Notice';
import { controlClass, Field } from '@/components/forms/Field';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import type { Account, SlotCode } from '@/features/auth/api';
import { useMajors, useProgrammes, useSlotOptions, useSubjects } from '@/features/taxonomy/api';
import { emptyPlace, placeFromSaved, type Place } from '@/features/taxonomy/place';
import { PlacePicker } from '@/features/taxonomy/PlacePicker';
import { saveStudentProfile } from './api';
import { slotsForSemester } from './slots';
import { TermsCheckbox } from './TermsCheckbox';
import { useSave } from './useSave';

const OTHER = 'other';
type StudentFormProps = { saved: Account['student']; onSaved?: () => void };

export function StudentForm({ saved, onSaved }: StudentFormProps) {
  const { t } = useTranslation();
  const [place, setPlace] = useState<Place>(saved ? placeFromSaved(saved) : emptyPlace);
  const [semester, setSemester] = useState<number | null>(saved?.semester ?? null);
  // A programme's id, OTHER for a stream that is not listed, or empty until chosen.
  const [stream, setStream] = useState(
    saved?.programme_id ?? (saved?.major_subject_id ? OTHER : ''),
  );
  const programmeId = stream === '' || stream === OTHER ? null : stream;
  const [chosenMajor, setChosenMajor] = useState<string | null>(saved?.major_subject_id ?? null);
  const [slots, setSlots] = useState<Partial<Record<SlotCode, string>>>(saved?.slots ?? {});
  const [terms, setTerms] = useState(false);
  const [tried, setTried] = useState(false);
  const { pending, failure, save } = useSave();

  const subjects = useSubjects();
  const programmes = useProgrammes();
  const slotOptions = useSlotOptions(programmeId, semester);
  // Matches the database: minor, VAC and the rest belong to bachelor's courses.
  const isMasters =
    programmes.data?.find((item) => item.id === programmeId)?.level === 'postgraduate';
  const active = isMasters ? [] : slotsForSemester(semester);
  const general = programmes.data?.filter((item) => item.university_id === null) ?? [];
  const local =
    programmes.data?.filter(
      (item) => item.university_id !== null && item.university_id === place.universityId,
    ) ?? [];
  const majors = useMajors(programmeId, stream !== '');
  const only = majors.data?.length === 1 ? majors.data[0] : undefined;
  const majorId = only?.id ?? majors.data?.find((item) => item.id === chosenMajor)?.id ?? null;

  const configured = (slot: SlotCode) =>
    (slotOptions.data ?? []).filter((option) => option.slot_code === slot);
  const isRequired = (slot: SlotCode) => configured(slot).some((option) => option.required);
  const choices = (slot: SlotCode) => {
    const allowed = new Set(configured(slot).map((option) => option.subject_id));
    // The major cannot be the minor as well.
    const all = (subjects.data ?? []).filter(
      (subject) => slot !== 'MINOR' || subject.id !== majorId,
    );
    return allowed.size > 0 ? all.filter((subject) => allowed.has(subject.id)) : all;
  };

  const required = t('forms.required');
  const errors = {
    university: place.universityId ? undefined : required,
    college: place.college || !place.universityId ? undefined : t('place.collegeRequired'),
    stream: stream ? undefined : required,
    major: majorId || !stream ? undefined : required,
    semester: semester ? undefined : required,
    terms: saved || terms ? undefined : t('onboarding.termsRequired'),
  };
  const missingSlot = active.some((slot) => isRequired(slot) && !slots[slot]);
  const valid = !Object.values(errors).some(Boolean) && !missingSlot;

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setTried(true);
    if (!valid || semester === null) return;
    // Subjects from another semester are dropped, not sent.
    const kept = Object.fromEntries(
      active.flatMap((slot) => (slots[slot] ? [[slot, slots[slot]]] : [])),
    );
    void save(
      () =>
        saveStudentProfile({
          place,
          semester,
          programmeId,
          majorId,
          slots: kept,
          acceptTerms: terms,
        }),
      onSaved,
    );
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-6">
      <PlacePicker
        value={place}
        onChange={(next) => {
          if (next.universityId !== place.universityId) {
            // A programme of the old university cannot stay.
            if (local.some((item) => item.id === stream)) setStream('');
          }
          setPlace(next);
        }}
        errors={tried ? errors : {}}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          label={t('onboarding.stream')}
          hint={t('onboarding.streamHint')}
          error={tried ? errors.stream : undefined}
        >
          {(props) => (
            <select
              {...props}
              className={controlClass}
              value={stream}
              onChange={(event) => {
                setStream(event.target.value);
                setChosenMajor(null);
              }}
            >
              <option value="">
                {programmes.isPending ? t('common.loading') : t('onboarding.chooseStream')}
              </option>
              {general.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
              {local.length > 0 ? (
                <optgroup label={t('onboarding.localStreams')}>
                  {local.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </optgroup>
              ) : null}
              <option value={OTHER}>{t('onboarding.otherStream')}</option>
            </select>
          )}
        </Field>
        <Field
          label={t('onboarding.major')}
          hint={
            only ? t('onboarding.majorFixed') : stream ? undefined : t('onboarding.streamFirst')
          }
          error={tried ? errors.major : undefined}
        >
          {(props) => (
            <Combobox
              {...props}
              disabled={!stream || only !== undefined}
              groups={[{ options: majors.data ?? [] }]}
              value={majorId}
              placeholder={
                stream && majors.isPending ? t('common.loading') : t('onboarding.chooseMajor')
              }
              searchPlaceholder={t('onboarding.searchSubject')}
              onSelect={(id) => {
                setChosenMajor(id);
                setSlots((current) =>
                  Object.fromEntries(
                    Object.entries(current).filter(
                      ([slot, value]) => slot !== 'MINOR' || value !== id,
                    ),
                  ),
                );
              }}
            />
          )}
        </Field>
      </div>
      {programmes.isError || majors.isError ? (
        <Notice tone="error">{t('errors.listFailed')}</Notice>
      ) : null}
      <Field label={t('onboarding.semester')} error={tried ? errors.semester : undefined}>
        {(props) => (
          <select
            {...props}
            className={controlClass}
            value={semester ?? ''}
            onChange={(event) => setSemester(Number(event.target.value) || null)}
          >
            <option value="">{t('onboarding.chooseSemester')}</option>
            {Array.from({ length: 10 }, (_, index) => index + 1).map((number) => (
              <option key={number} value={number}>
                {t('onboarding.semesterNumber', { number })}
              </option>
            ))}
          </select>
        )}
      </Field>
      {active.length > 0 ? (
        <fieldset className="space-y-5 border-t pt-6">
          <legend className="sr-only">{t('onboarding.subjects')}</legend>
          <div>
            <h2 aria-hidden className="text-2xl font-extrabold">
              {t('onboarding.subjects')}
            </h2>
            <p className="mt-1 text-muted-foreground">{t('onboarding.subjectsHint')}</p>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            {active.map((slot) => (
              <Field
                key={slot}
                label={t(`slots.${slot}`)}
                error={tried && isRequired(slot) && !slots[slot] ? required : undefined}
              >
                {(props) => (
                  <Combobox
                    {...props}
                    groups={[{ options: choices(slot) }]}
                    value={slots[slot] ?? null}
                    placeholder={t('onboarding.chooseSubject')}
                    searchPlaceholder={t('onboarding.searchSubject')}
                    onSelect={(id) =>
                      setSlots(({ [slot]: current, ...rest }) =>
                        current === id ? rest : { ...rest, [slot]: id },
                      )
                    }
                  />
                )}
              </Field>
            ))}
          </div>
          {semester !== null && semester >= 4 ? (
            <p className="rounded-xl bg-secondary p-4 text-sm text-muted-foreground">
              {t('onboarding.papersLater')}
            </p>
          ) : null}
        </fieldset>
      ) : null}
      {saved ? null : (
        <TermsCheckbox
          checked={terms}
          onChange={setTerms}
          error={tried ? errors.terms : undefined}
        />
      )}
      {tried && !valid ? <Notice tone="error">{t('forms.fixErrors')}</Notice> : null}
      {failure ? <Notice tone="error">{t(failure)}</Notice> : null}
      <Button type="submit" size="lg" disabled={pending} className="w-full">
        {pending ? t('common.working') : t(saved ? 'common.save' : 'onboarding.finish')}
      </Button>
    </form>
  );
}
