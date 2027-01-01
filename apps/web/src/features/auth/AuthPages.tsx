import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Notice } from '@/components/common/Notice';
import { PageHeader } from '@/components/common/PageHeader';
import { PageLoading } from '@/components/common/PageLoading';
import { TextField } from '@/components/forms/Field';
import { useForm } from '@/components/forms/useForm';
import { Button } from '@/components/ui/button';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useMessage } from '@/i18n/useMessage';
import { isConnected, requestPasswordReset, setNewPassword, signIn, signUp } from './api';
import { useAuth } from './context';
import { PasswordField } from './PasswordField';
import { forgotSchema, resetSchema, signInSchema, signUpSchema } from './schemas';

function AuthCard({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  usePageTitle(title);
  return (
    <div className="max-w-130">
      <PageHeader title={title} text={intro} />
      {isConnected ? null : (
        <Notice tone="warning" className="mb-6">
          {t('errors.notConnected')}
        </Notice>
      )}
      {children}
    </div>
  );
}

const linkClass = 'font-semibold text-foreground underline underline-offset-4 hover:text-primary';

export function SignInPage() {
  const { t } = useTranslation();
  const message = useMessage();
  const auth = useAuth();
  const [params] = useSearchParams();
  // On success the session changes and SignedOutOnly moves the person on.
  const form = useForm(signInSchema, ({ email, password }) => signIn(email, password));
  return (
    <AuthCard title={t('auth.signIn')}>
      <form noValidate onSubmit={form.onSubmit} className="space-y-5">
        {auth.status === 'signedOut' && auth.ended && !form.failure ? (
          <Notice tone="warning">{t('errors.signedOut')}</Notice>
        ) : null}
        {form.failure ? <Notice tone="error">{t(form.failure)}</Notice> : null}
        <TextField
          name="email"
          type="email"
          dir="ltr"
          autoComplete="email"
          label={t('auth.email')}
          error={message(form.errors.email)}
        />
        <PasswordField label={t('auth.password')} error={message(form.errors.password)} />
        <Button type="submit" size="lg" className="w-full" disabled={form.pending}>
          {form.pending ? t('common.working') : t('auth.signIn')}
        </Button>
      </form>
      <p className="mt-6 text-sm">
        <Link to="/forgot-password" className={linkClass}>
          {t('auth.forgot')}
        </Link>
      </p>
      <p className="mt-2 text-sm text-muted-foreground">
        {t('auth.noAccount')}{' '}
        <Link to={{ pathname: '/sign-up', search: params.toString() }} className={linkClass}>
          {t('auth.signUp')}
        </Link>
      </p>
    </AuthCard>
  );
}

export function SignUpPage() {
  const { t } = useTranslation();
  const message = useMessage();
  const [params] = useSearchParams();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const form = useForm(signUpSchema, async ({ displayName, email, password }) => {
    if (!(await signUp(displayName, email, password))) setSentTo(email);
  });
  if (sentTo) {
    return (
      <AuthCard title={t('auth.checkEmail')}>
        <p>
          {t('auth.confirmSent')} <bdi dir="ltr">{sentTo}</bdi>
        </p>
        <p className="mt-4 text-muted-foreground">{t('auth.confirmHelp')}</p>
        <Button asChild variant="outline" className="mt-6">
          <Link to="/sign-in">{t('auth.signIn')}</Link>
        </Button>
      </AuthCard>
    );
  }
  return (
    <AuthCard title={t('auth.signUp')} intro={t('auth.signUpIntro')}>
      <form noValidate onSubmit={form.onSubmit} className="space-y-5">
        {form.failure ? <Notice tone="error">{t(form.failure)}</Notice> : null}
        <TextField
          name="displayName"
          dir="auto"
          autoComplete="name"
          label={t('auth.name')}
          hint={t('auth.nameHint')}
          error={message(form.errors.displayName)}
        />
        <TextField
          name="email"
          type="email"
          dir="ltr"
          autoComplete="email"
          label={t('auth.email')}
          error={message(form.errors.email)}
        />
        <PasswordField isNew label={t('auth.password')} error={message(form.errors.password)} />
        <Button type="submit" size="lg" className="w-full" disabled={form.pending}>
          {form.pending ? t('common.working') : t('auth.signUp')}
        </Button>
      </form>
      <p className="mt-6 text-sm text-muted-foreground">
        {t('auth.haveAccount')}{' '}
        <Link to={{ pathname: '/sign-in', search: params.toString() }} className={linkClass}>
          {t('auth.signIn')}
        </Link>
      </p>
    </AuthCard>
  );
}

export function ForgotPasswordPage() {
  const { t } = useTranslation();
  const message = useMessage();
  const [sent, setSent] = useState(false);
  const form = useForm(forgotSchema, async ({ email }) => {
    await requestPasswordReset(email);
    setSent(true);
  });
  return (
    <AuthCard title={t('auth.resetTitle')} intro={t('auth.resetIntro')}>
      <form noValidate onSubmit={form.onSubmit} className="space-y-5">
        {form.failure ? <Notice tone="error">{t(form.failure)}</Notice> : null}
        {sent && !form.failure ? <Notice tone="success">{t('auth.resetSent')}</Notice> : null}
        <TextField
          name="email"
          type="email"
          dir="ltr"
          autoComplete="email"
          label={t('auth.email')}
          error={message(form.errors.email)}
        />
        <Button type="submit" size="lg" className="w-full" disabled={form.pending}>
          {form.pending ? t('common.working') : t(sent ? 'auth.sendAgain' : 'auth.sendLink')}
        </Button>
      </form>
    </AuthCard>
  );
}

/** The email link signs the person in for long enough to choose a new password. */
export function ResetPasswordPage() {
  const { t } = useTranslation();
  const message = useMessage();
  const navigate = useNavigate();
  const auth = useAuth();
  const form = useForm(resetSchema, async ({ password }) => {
    await setNewPassword(password);
    await navigate('/feed', { replace: true });
  });
  if (auth.status === 'loading') return <PageLoading />;
  if (auth.status === 'signedOut') {
    return (
      <AuthCard title={t('auth.linkExpired')} intro={t('auth.linkExpiredHelp')}>
        <Button asChild>
          <Link to="/forgot-password">{t('auth.sendLink')}</Link>
        </Button>
      </AuthCard>
    );
  }
  return (
    <AuthCard title={t('auth.newPassword')}>
      <form noValidate onSubmit={form.onSubmit} className="space-y-5">
        {form.failure ? <Notice tone="error">{t(form.failure)}</Notice> : null}
        <PasswordField isNew label={t('auth.newPassword')} error={message(form.errors.password)} />
        <Button type="submit" size="lg" className="w-full" disabled={form.pending}>
          {form.pending ? t('common.working') : t('auth.savePassword')}
        </Button>
      </form>
    </AuthCard>
  );
}
