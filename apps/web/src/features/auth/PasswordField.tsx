import { Check, Circle, Eye, EyeOff } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { controlClass, Field } from '@/components/forms/Field';
import { cn } from '@/lib/utils';
import { passwordRuleNames, passwordRules, passwordStrength, strengths } from './password';

type PasswordFieldProps = {
  label: ReactNode;
  error?: string | undefined;
  /** A new password also shows what it needs and how strong it is. */
  isNew?: boolean;
};

const colours = ['bg-destructive', 'bg-brand', 'bg-success', 'bg-success'];
const words = ['text-destructive', 'text-warning', 'text-success', 'text-success'];

export function PasswordField({ label, error, isNew = false }: PasswordFieldProps) {
  const { t } = useTranslation();
  const [value, setValue] = useState('');
  const [visible, setVisible] = useState(false);
  const level = passwordStrength(value);
  return (
    <div>
      <Field label={label} error={error}>
        {(props) => (
          // Always left to right, so the eye sits where a typed password ends.
          <div dir="ltr" className="relative">
            <input
              {...props}
              aria-describedby={
                [isNew ? 'password-needs' : '', props['aria-describedby'] ?? '']
                  .filter(Boolean)
                  .join(' ') || undefined
              }
              name="password"
              type={visible ? 'text' : 'password'}
              dir="ltr"
              autoComplete={isNew ? 'new-password' : 'current-password'}
              autoCapitalize="none"
              spellCheck={false}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              className={cn(controlClass, 'ps-4 pe-12')}
            />
            <button
              type="button"
              aria-pressed={visible}
              aria-label={t('auth.showPassword')}
              onClick={() => setVisible(!visible)}
              className="absolute inset-y-0 end-0 flex w-12 items-center justify-center rounded-xl text-muted-foreground hover:text-primary"
            >
              {visible ? (
                <EyeOff aria-hidden className="size-5" />
              ) : (
                <Eye aria-hidden className="size-5" />
              )}
            </button>
          </div>
        )}
      </Field>
      {isNew ? (
        <div className="mt-3 rounded-xl bg-secondary p-4 text-sm">
          <div className="flex items-center gap-3">
            <div aria-hidden className="flex flex-1 gap-1.5">
              {strengths.map((name, index) => (
                <span
                  key={name}
                  className={cn(
                    'h-1.5 flex-1 rounded-full transition-colors duration-200',
                    value && index <= level ? colours[level] : 'bg-foreground/15',
                  )}
                />
              ))}
            </div>
            <p role="status" className={cn('min-w-14 text-end font-bold', value && words[level])}>
              {value ? t(`auth.strength.${strengths[level] ?? 'weak'}`) : null}
            </p>
          </div>
          <div id="password-needs" className="mt-3">
            <p className="font-semibold">{t('auth.passwordNeeds')}</p>
            <ul className="mt-1.5 grid gap-1 sm:grid-cols-2">
              {passwordRuleNames.map((rule) => {
                const met = passwordRules[rule](value);
                return (
                  <li
                    key={rule}
                    className={cn(
                      'flex items-center gap-2',
                      met ? 'font-medium text-success' : 'text-muted-foreground',
                    )}
                  >
                    {met ? (
                      <Check aria-hidden className="size-4 shrink-0" />
                    ) : (
                      <Circle aria-hidden className="size-4 shrink-0" />
                    )}
                    {t(`auth.rules.${rule}`)}
                    {met ? <span className="sr-only">, {t('auth.ruleMet')}</span> : null}
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-muted-foreground">{t('auth.strongerTip')}</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
