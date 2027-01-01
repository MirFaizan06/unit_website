import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { Notice } from '@/components/common/Notice';
import { useForm } from '@/components/forms/useForm';
import { Button } from '@/components/ui/button';
import { useMessage } from '@/i18n/useMessage';
import { deleteAccount } from './api';
import { PasswordField } from './PasswordField';

const schema = z.object({
  password: z.string().min(1, { error: 'forms.passwordRequired' }),
});

export function DeleteAccount() {
  const { t } = useTranslation();
  const message = useMessage();
  const [open, setOpen] = useState(false);
  const form = useForm(schema, ({ password }) => deleteAccount(password));
  return (
    <section className="surface p-5 text-start sm:p-6">
      <h2 className="text-2xl font-extrabold">{t('deleteAccount.title')}</h2>
      <p className="mt-2 max-w-prose text-muted-foreground">{t('deleteAccount.text')}</p>
      {open ? (
        <form noValidate onSubmit={form.onSubmit} className="mt-5 space-y-5">
          <p className="font-medium">{t('deleteAccount.explain')}</p>
          <PasswordField label={t('auth.password')} error={message(form.errors.password)} />
          {form.failure ? (
            <Notice tone="error">
              {t(
                form.failure === 'errors.invalidCredentials'
                  ? 'deleteAccount.wrongPassword'
                  : form.failure,
              )}
            </Notice>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              disabled={form.pending}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {form.pending ? t('common.working') : t('deleteAccount.confirm')}
            </Button>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {t('common.cancel')}
            </Button>
          </div>
        </form>
      ) : (
        <Button variant="outline" className="mt-4" onClick={() => setOpen(true)}>
          {t('deleteAccount.title')}
        </Button>
      )}
    </section>
  );
}
