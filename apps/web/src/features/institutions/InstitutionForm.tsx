import { useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Notice } from '@/components/common/Notice';
import { controlClass, Field, TextField } from '@/components/forms/Field';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import type { Institution } from '@/features/auth/api';
import { useAccount } from '@/features/auth/context';
import { TermsCheckbox } from '@/features/onboarding/TermsCheckbox';
import { useSave } from '@/features/onboarding/useSave';
import { useColleges, useUniversities } from '@/features/taxonomy/api';
import { cn } from '@/lib/utils';
import { saveInstitution, type Choice } from './api';

const kinds = ['university', 'college'] as const;
const saidBefore = (id: string | null, other: string | null): Choice =>
  id ? { id } : other ? { typed: other } : null;

/** Adds https:// when it was left out. Null means it is not a web address. */
function webAddress(text: string): string | null {
  const value = text.trim();
  if (value === '') return '';
  const full = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  return URL.canParse(full) && new URL(full).hostname.includes('.') && !/\s/.test(value)
    ? full
    : null;
}

type PickerProps = {
  label: string;
  placeholder: string;
  options: { id: string; name: string }[];
  value: Choice;
  error: string | undefined;
  onChange: (choice: Choice) => void;
};
function Picker({ label, placeholder, options, value, error, onChange }: PickerProps) {
  const { t } = useTranslation();
  return (
    <Field label={label} hint={t('institutions.typeHint')} error={error}>
      {(props) => (
        <Combobox
          {...props}
          groups={[{ options }]}
          value={value && 'id' in value ? value.id : null}
          valueLabel={value && 'typed' in value ? value.typed : null}
          placeholder={placeholder}
          searchPlaceholder={t('institutions.searchOrType')}
          onSelect={(id) => onChange({ id })}
          onUseTyped={(typed) => onChange({ typed: typed.slice(0, 120) })}
          typedLabel={(name) => t('place.useTyped', { name })}
        />
      )}
    </Field>
  );
}

type InstitutionFormProps = { saved: Institution | null; onSaved?: () => void };

export function InstitutionForm({ saved, onSaved }: InstitutionFormProps) {
  const { t } = useTranslation();
  const account = useAccount();
  // Once checked, an account stays with its institution. Only the contact can change.
  const verified = saved?.status === 'verified';
  const [kind, setKind] = useState(saved?.kind ?? null);
  const [university, setUniversity] = useState(
    saidBefore(saved?.university_id ?? null, saved?.university_other ?? null),
  );
  const [college, setCollege] = useState(
    saidBefore(saved?.college_id ?? null, saved?.college_other ?? null),
  );
  const [website, setWebsite] = useState(saved?.website ?? '');
  const [contactName, setContactName] = useState(saved?.contact_name ?? account.display_name);
  const [contactRole, setContactRole] = useState(saved?.contact_role ?? '');
  const [message, setMessage] = useState(saved?.message ?? '');
  const [authorised, setAuthorised] = useState(false);
  const [terms, setTerms] = useState(false);
  const [tried, setTried] = useState(false);
  const { pending, failure, save } = useSave();
  const universities = useUniversities();
  const colleges = useColleges(
    university && 'id' in university ? university.id : null,
    kind === 'college' && !verified,
  );

  const address = webAddress(website);
  const required = t('forms.required');
  const errors = {
    kind: kind ? undefined : required,
    university: university ? undefined : required,
    college: kind !== 'college' || college ? undefined : required,
    website: address === null ? t('institutions.websiteInvalid') : undefined,
    contactName: contactName.trim() ? undefined : t('forms.nameRequired'),
    contactRole: contactRole.trim().length < 2 ? t('institutions.roleRequired') : undefined,
    authorised: verified || authorised ? undefined : t('onboarding.termsRequired'),
    terms: saved || terms ? undefined : t('onboarding.termsRequired'),
  };
  const valid = !Object.values(errors).some(Boolean);
  const shown: Partial<typeof errors> = tried ? errors : {};

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setTried(true);
    if (!valid || !kind) return;
    void save(
      () =>
        saveInstitution({
          kind,
          university,
          college,
          website: address ?? '',
          contactName: contactName.trim(),
          contactRole: contactRole.trim(),
          message: message.trim(),
          authorised,
          acceptTerms: terms,
        }),
      onSaved,
    );
  }

  if (universities.isError || colleges.isError) {
    return <Notice tone="error">{t('errors.listFailed')}</Notice>;
  }
  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-6">
      {verified ? null : (
        <>
          <fieldset aria-describedby={shown.kind ? 'kind-error' : undefined}>
            <legend className="mb-2 text-sm font-semibold">{t('institutions.kind')}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {kinds.map((option) => (
                <label
                  key={option}
                  className={cn(
                    'flex min-h-13 cursor-pointer items-center gap-3 rounded-xl border px-4 font-semibold',
                    kind === option
                      ? 'border-foreground bg-primary-soft'
                      : 'hover:border-foreground',
                  )}
                >
                  <input
                    type="radio"
                    name="institution-kind"
                    className="size-5 shrink-0 accent-primary"
                    checked={kind === option}
                    onChange={() => setKind(option)}
                  />
                  {t(`institutions.kinds.${option}`)}
                </label>
              ))}
            </div>
            {shown.kind ? (
              <p id="kind-error" className="mt-1.5 text-sm text-destructive">
                {shown.kind}
              </p>
            ) : null}
          </fieldset>
          {kind ? (
            <Picker
              label={t(kind === 'college' ? 'institutions.belongsTo' : 'institutions.university')}
              placeholder={t('institutions.chooseUniversity')}
              options={universities.data ?? []}
              value={university}
              error={shown.university}
              onChange={setUniversity}
            />
          ) : null}
          {kind === 'college' ? (
            <Picker
              label={t('institutions.college')}
              placeholder={t('institutions.chooseCollege')}
              options={colleges.data ?? []}
              value={college}
              error={shown.college}
              onChange={setCollege}
            />
          ) : null}
        </>
      )}
      <TextField
        type="url"
        inputMode="url"
        dir="ltr"
        maxLength={190}
        label={t('institutions.website')}
        hint={t('forms.optional')}
        value={website}
        onChange={(event) => setWebsite(event.target.value)}
        error={shown.website}
      />
      <div className="grid gap-6 sm:grid-cols-2">
        <TextField
          dir="auto"
          autoComplete="name"
          maxLength={80}
          label={t('institutions.yourName')}
          value={contactName}
          onChange={(event) => setContactName(event.target.value)}
          error={shown.contactName}
        />
        <TextField
          dir="auto"
          autoComplete="organization-title"
          maxLength={80}
          label={t('institutions.role')}
          hint={t('institutions.roleHint')}
          value={contactRole}
          onChange={(event) => setContactRole(event.target.value)}
          error={shown.contactRole}
        />
      </div>
      {verified ? null : (
        <>
          <Field label={t('institutions.message')} hint={t('institutions.messageHint')}>
            {(props) => (
              <textarea
                {...props}
                dir="auto"
                rows={3}
                maxLength={1000}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                className={cn(controlClass, 'h-auto py-2.5')}
              />
            )}
          </Field>
          <div>
            <label className="flex items-start gap-3">
              <input
                type="checkbox"
                className="mt-1 size-5 shrink-0 accent-primary"
                checked={authorised}
                aria-invalid={Boolean(shown.authorised)}
                aria-describedby={shown.authorised ? 'authorised-error' : undefined}
                onChange={(event) => setAuthorised(event.target.checked)}
              />
              <span>{t('institutions.authorised')}</span>
            </label>
            {shown.authorised ? (
              <p id="authorised-error" className="mt-1.5 text-sm text-destructive">
                {shown.authorised}
              </p>
            ) : null}
          </div>
        </>
      )}
      {saved ? null : <TermsCheckbox checked={terms} onChange={setTerms} error={shown.terms} />}
      {tried && !valid ? <Notice tone="error">{t('forms.fixErrors')}</Notice> : null}
      {failure ? <Notice tone="error">{t(failure)}</Notice> : null}
      <Button type="submit" size="lg" disabled={pending} className="w-full">
        {pending
          ? t('common.working')
          : t(
              verified
                ? 'common.save'
                : saved && saved.status !== 'pending'
                  ? 'institutions.sendAgain'
                  : 'institutions.send',
            )}
      </Button>
    </form>
  );
}
