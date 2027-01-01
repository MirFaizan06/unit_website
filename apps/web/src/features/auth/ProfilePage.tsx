import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Avatar } from '@/components/common/Avatar';
import { Notice } from '@/components/common/Notice';
import { PageHeader } from '@/components/common/PageHeader';
import { controlClass, Field, TextField } from '@/components/forms/Field';
import { useForm } from '@/components/forms/useForm';
import { Button } from '@/components/ui/button';
import { InstitutionForm } from '@/features/institutions/InstitutionForm';
import { StudentForm } from '@/features/onboarding/StudentForm';
import { TeacherForm } from '@/features/onboarding/TeacherForm';
import { VisibilitySetting } from '@/features/people/VisibilitySetting';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useMessage } from '@/i18n/useMessage';
import { cn } from '@/lib/utils';
import { signOut, updateProfile } from './api';
import { useAccount } from './context';
import { DeleteAccount } from './DeleteAccount';
import { profileSchema } from './schemas';

export function ProfilePage() {
  const { t } = useTranslation();
  usePageTitle(t('nav.profile'));
  const message = useMessage();
  const account = useAccount();
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState<'about' | 'academic' | null>(null);
  const form = useForm(profileSchema, async ({ displayName, bio }) => {
    setSaved(null);
    await updateProfile(account.id, { display_name: displayName, bio });
    await queryClient.invalidateQueries({ queryKey: ['account'] });
    setSaved('about');
  });
  const verified = account.institution?.status === 'verified';
  const done = <Notice tone="success">{t('profile.saved')}</Notice>;
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        lead={<Avatar name={account.display_name} size="lg" />}
        title={<bdi className="font-sans">{account.display_name}</bdi>}
        text={
          <>
            {account.account_type ? t(`admin.types.${account.account_type}`) : null}
            {account.student ? (
              <span className="block">
                {[account.student.programme_name, account.student.major_name]
                  .filter(Boolean)
                  .map((item) => `${item}, `)}
                {t('onboarding.semesterNumber', { number: account.student.semester })}
                <span className="block">
                  <bdi>{account.student.college_name ?? account.student.university_name}</bdi>
                </span>
              </span>
            ) : null}
          </>
        }
        action={
          <Button variant="outline" size="sm" onClick={() => void signOut()}>
            {t('auth.signOut')}
          </Button>
        }
      />
      {account.teacher && account.teacher.activation_status !== 'active' ? (
        <Notice tone="warning">{t('profile.teacherPending')}</Notice>
      ) : null}

      <section className="surface p-5 sm:p-6">
        <h2 className="mb-5 text-2xl font-extrabold">{t('profile.about')}</h2>
        <form noValidate onSubmit={form.onSubmit} className="space-y-5">
          <TextField
            name="displayName"
            dir="auto"
            autoComplete="name"
            defaultValue={account.display_name}
            label={t('auth.name')}
            readOnly={verified}
            hint={verified ? t('institutions.nameFixed') : undefined}
            error={message(form.errors.displayName)}
          />
          <Field
            label={t('profile.bio')}
            hint={t('forms.optional')}
            error={message(form.errors.bio)}
          >
            {(props) => (
              <textarea
                {...props}
                name="bio"
                dir="auto"
                rows={3}
                defaultValue={account.bio ?? ''}
                className={cn(controlClass, 'h-auto py-2.5')}
              />
            )}
          </Field>
          {form.failure ? <Notice tone="error">{t(form.failure)}</Notice> : null}
          {saved === 'about' ? done : null}
          <Button type="submit" disabled={form.pending}>
            {form.pending ? t('common.working') : t('common.save')}
          </Button>
        </form>
      </section>

      {account.institution && !verified ? null : <VisibilitySetting />}

      {account.account_type === 'admin' ? null : (
        <section className="surface p-5 sm:p-6">
          <h2 className="mb-5 text-2xl font-extrabold">
            {t(
              account.institution
                ? 'institutions.profile'
                : account.teacher
                  ? 'profile.teaching'
                  : 'profile.studies',
            )}
          </h2>
          {account.institution ? (
            <InstitutionForm saved={account.institution} onSaved={() => setSaved('academic')} />
          ) : account.teacher ? (
            <TeacherForm saved={account.teacher} onSaved={() => setSaved('academic')} />
          ) : (
            <StudentForm saved={account.student} onSaved={() => setSaved('academic')} />
          )}
          {saved === 'academic' ? <div className="mt-5">{done}</div> : null}
        </section>
      )}
      {account.account_type === 'student' && !account.can_upload ? (
        <section className="surface flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
          <div className="min-w-0 flex-1 basis-60">
            <h2 className="text-2xl font-extrabold">{t('contribute.title')}</h2>
            <p className="mt-1 text-muted-foreground">{t('contribute.intro')}</p>
          </div>
          <Button asChild variant="outline">
            <Link to="/upload">{t('contribute.open')}</Link>
          </Button>
        </section>
      ) : null}
      {account.account_type === 'admin' ? null : <DeleteAccount />}
    </div>
  );
}
