import { z } from 'zod';
import { passwordRuleNames, passwordRules } from './password';

// Messages are translation keys, resolved where the error is shown.
export const email = z
  .string()
  .trim()
  .pipe(z.email({ error: 'forms.emailInvalid' }));
export const newPassword = z
  .string()
  .min(8, { error: 'forms.passwordShort' })
  .max(72, { error: 'forms.passwordLong' })
  .refine((value) => passwordRuleNames.every((rule) => passwordRules[rule](value)), {
    error: 'forms.passwordRules',
  });
export const displayName = z
  .string()
  .trim()
  .min(1, { error: 'forms.nameRequired' })
  .max(80, { error: 'forms.nameLong' });

export const signInSchema = z.object({
  email,
  password: z.string().min(1, { error: 'forms.passwordRequired' }),
});
export const signUpSchema = z.object({ displayName, email, password: newPassword });
export const forgotSchema = z.object({ email });
export const resetSchema = z.object({ password: newPassword });
export const profileSchema = z.object({
  displayName,
  bio: z.string().trim().max(500, { error: 'forms.bioLong' }),
});
