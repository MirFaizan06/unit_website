import { useTranslation } from 'react-i18next';
import { LegalLinks } from '@/features/legal/LegalLinks';

type TermsCheckboxProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string | undefined;
};

export function TermsCheckbox({ checked, onChange, error }: TermsCheckboxProps) {
  const { t } = useTranslation();
  return (
    <div>
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          className="mt-1 size-5 shrink-0 accent-primary"
          checked={checked}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? 'terms-error' : undefined}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span>{t('onboarding.terms')}</span>
      </label>
      <LegalLinks className="mt-2 ps-8" />
      {error ? (
        <p id="terms-error" className="mt-1.5 text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
