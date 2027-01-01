import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { Avatar } from '@/components/common/Avatar';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { signOut } from '@/features/auth/api';
import { useAccount } from '@/features/auth/context';
import { InstitutionForm } from '@/features/institutions/InstitutionForm';
import { usePageTitle } from '@/hooks/usePageTitle';
import { cn } from '@/lib/utils';
import { StudentForm } from './StudentForm';

const types = ['student', 'institution'] as const;

export function OnboardingPage() {
  const { t } = useTranslation();
  usePageTitle(t('onboarding.welcome').replace(/[,،]$/, ''));
  const account = useAccount();
  const [params] = useSearchParams();
  const [type, setType] = useState<(typeof types)[number] | null>(
    params.get('as') === 'institution' ? 'institution' : null,
  );
  return (
    <div className="max-w-2xl">
      <PageHeader
        lead={<Avatar name={account.display_name} size="lg" />}
        title={
          <>
            {t('onboarding.welcome')} <bdi>{account.display_name}</bdi>
          </>
        }
        text={type === 'institution' ? undefined : t('onboarding.intro')}
      />
      <fieldset className="mt-8">
        <legend className="mb-3 font-medium">{t('onboarding.who')}</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {types.map((option) => (
            <label
              key={option}
              className={cn(
                'flex cursor-pointer items-start gap-3 rounded-2xl border bg-card p-4 transition-colors duration-150',
                type === option ? 'border-foreground bg-primary-soft' : 'hover:border-foreground',
              )}
            >
              <input
                type="radio"
                name="account-type"
                className="mt-1 size-5 shrink-0 accent-primary"
                checked={type === option}
                onChange={() => setType(option)}
              />
              <span>
                <span className="block font-bold">{t(`onboarding.${option}`)}</span>
                <span className="block text-sm text-muted-foreground">
                  {t(`onboarding.${option}Text`)}
                </span>
              </span>
            </label>
          ))}
        </div>
        <p className="mt-3 text-sm text-muted-foreground">{t('onboarding.fixed')}</p>
      </fieldset>
      {type ? (
        <div className="surface mt-8 p-5 sm:p-7">
          {type === 'student' ? (
            <StudentForm saved={null} />
          ) : (
            <>
              <p className="mb-6 text-muted-foreground">{t('institutions.formIntro')}</p>
              <InstitutionForm saved={null} />
            </>
          )}
        </div>
      ) : null}
      <Button variant="link" className="mt-8 px-0" onClick={() => void signOut()}>
        {t('auth.signOut')}
      </Button>
    </div>
  );
}
