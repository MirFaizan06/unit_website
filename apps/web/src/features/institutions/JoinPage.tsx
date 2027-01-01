import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate } from 'react-router';
import { Notice } from '@/components/common/Notice';
import { PageHeader } from '@/components/common/PageHeader';
import { PageLoading } from '@/components/common/PageLoading';
import { TextField } from '@/components/forms/Field';
import { useForm } from '@/components/forms/useForm';
import { Button } from '@/components/ui/button';
import { isConnected, signOut, signUp } from '@/features/auth/api';
import { useAuth } from '@/features/auth/context';
import { PasswordField } from '@/features/auth/PasswordField';
import { signUpSchema } from '@/features/auth/schemas';
import { LegalLinks } from '@/features/legal/LegalLinks';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useMessage } from '@/i18n/useMessage';

const DETAILS = '/onboarding?as=institution';
const steps = ['account', 'details', 'check', 'share'] as const;
const linkClass = 'font-semibold text-foreground underline underline-offset-4 hover:text-primary';

function AccountForm() {
  const { t } = useTranslation();
  const message = useMessage();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const form = useForm(signUpSchema, async ({ displayName, email, password }) => {
    if (!(await signUp(displayName, email, password, DETAILS))) setSentTo(email);
  });
  if (sentTo) {
    return (
      <div role="status">
        <h2 className="title-section">{t('auth.checkEmail')}</h2>
        <p className="mt-3">
          {t('auth.confirmSent')} <bdi dir="ltr">{sentTo}</bdi>
        </p>
        <p className="mt-3 text-muted-foreground">{t('auth.confirmHelp')}</p>
      </div>
    );
  }
  return (
    <>
      <h2 className="title-section mb-5">{t('institutions.accountTitle')}</h2>
      <form noValidate onSubmit={form.onSubmit} className="space-y-5">
        {isConnected ? null : <Notice tone="warning">{t('errors.notConnected')}</Notice>}
        {form.failure ? <Notice tone="error">{t(form.failure)}</Notice> : null}
        <TextField
          name="displayName"
          dir="auto"
          autoComplete="name"
          label={t('institutions.yourName')}
          hint={t('institutions.yourNameHint')}
          error={message(form.errors.displayName)}
        />
        <TextField
          name="email"
          type="email"
          dir="ltr"
          autoComplete="email"
          label={t('institutions.officialEmail')}
          hint={t('institutions.officialEmailHint')}
          error={message(form.errors.email)}
        />
        <PasswordField isNew label={t('auth.password')} error={message(form.errors.password)} />
        <Button type="submit" size="lg" className="w-full" disabled={form.pending}>
          {form.pending ? t('common.working') : t('auth.signUp')}
        </Button>
      </form>
      <p className="mt-5 text-sm text-muted-foreground">
        {t('auth.haveAccount')}{' '}
        <Link to={`/sign-in?${new URLSearchParams({ next: DETAILS })}`} className={linkClass}>
          {t('auth.signIn')}
        </Link>
      </p>
      <LegalLinks className="mt-3" />
    </>
  );
}

export function JoinPage() {
  const { t } = useTranslation();
  usePageTitle(t('institutions.title'));
  const auth = useAuth();
  if (auth.status === 'loading') return <PageLoading />;
  if (auth.status === 'signedIn') {
    if (auth.account.institution) return <Navigate replace to="/upload" />;
    if (!auth.account.onboarded) return <Navigate replace to={DETAILS} />;
  }
  return (
    <>
      <PageHeader title={t('institutions.title')} text={t('institutions.intro')} />
      <div className="grid items-start gap-8 lg:grid-cols-2">
        <ol className="divide-y">
          {steps.map((step, index) => (
            <li key={step} className="flex gap-4 py-4">
              <span aria-hidden className="tile font-extrabold">
                {index + 1}
              </span>
              <div>
                <h2 className="text-lg font-extrabold">{t(`institutions.steps.${step}.name`)}</h2>
                <p className="text-muted-foreground">{t(`institutions.steps.${step}.text`)}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="surface min-w-0 p-5 sm:p-7">
          {auth.status === 'signedIn' ? (
            <>
              <p>{t('institutions.ownAccount')}</p>
              <Button className="mt-5" onClick={() => void signOut()}>
                {t('institutions.signOutFirst')}
              </Button>
            </>
          ) : (
            <AccountForm />
          )}
        </div>
      </div>
    </>
  );
}
