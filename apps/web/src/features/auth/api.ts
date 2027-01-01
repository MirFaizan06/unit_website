import type { Session } from '@supabase/supabase-js';
import { z } from 'zod';
import { requireSupabase, supabase } from '@/lib/supabase';

export const slotCodes = ['MINOR', 'VAC1', 'VAC2', 'MD', 'AEC', 'SKILL'] as const;
export type SlotCode = (typeof slotCodes)[number];

const place = z.object({
  university_id: z.string(),
  university_name: z.string(),
  college_id: z.string().nullable(),
  college_other: z.string().nullable(),
  college_name: z.string().nullable(),
});

const institution = z.object({
  kind: z.enum(['university', 'college']),
  status: z.enum(['pending', 'verified', 'rejected', 'revoked']),
  review_note: z.string().nullable(),
  name: z.string(),
  university_id: z.string().nullable(),
  university_other: z.string().nullable(),
  university_name: z.string().nullable(),
  college_id: z.string().nullable(),
  college_other: z.string().nullable(),
  website: z.string().nullable(),
  contact_name: z.string(),
  contact_role: z.string(),
  message: z.string().nullable(),
});
export type Institution = z.infer<typeof institution>;

const accountSchema = z.object({
  id: z.string(),
  display_name: z.string(),
  bio: z.string().nullable(),
  account_type: z.enum(['student', 'teacher', 'admin', 'institution']).nullable(),
  account_status: z.enum(['active', 'suspended', 'deleted']),
  is_verified: z.boolean(),
  is_public: z.boolean(),
  can_upload: z.boolean(),
  onboarded: z
    .boolean()
    .nullable()
    .transform((value) => value === true),
  student: place
    .extend({
      semester: z.number(),
      programme_id: z.string().nullable(),
      programme_name: z.string().nullable(),
      major_subject_id: z.string().nullable(),
      major_name: z.string().nullable(),
      slots: z.partialRecord(z.enum(slotCodes), z.string()),
    })
    .nullable(),
  teacher: z
    .object({
      activation_status: z.enum(['pending_activation', 'active', 'inactive', 'suspended']),
      verification_status: z.enum(['not_verified', 'pending', 'verified', 'revoked']),
      bio: z.string().nullable(),
      places: z
        .array(place.extend({ subject_ids: z.array(z.string()) }))
        .nullable()
        .transform((value) => value ?? []),
    })
    .nullable(),
  // Missing while the database is older than the app.
  institution: institution.nullish().transform((value) => value ?? null),
});
export type Account = z.infer<typeof accountSchema>;

export const isConnected = supabase !== null;

export function watchSession(listener: (session: Session | null) => void) {
  if (!supabase) {
    listener(null);
    return () => undefined;
  }
  // Fires once with the stored session, then again on every change.
  const { data } = supabase.auth.onAuthStateChange((_event, session) => listener(session));
  return () => data.subscription.unsubscribe();
}

export async function fetchAccount(): Promise<Account> {
  const { data, error } = await requireSupabase().rpc('my_account');
  if (error) throw error;
  return accountSchema.parse(data);
}

export async function signIn(email: string, password: string) {
  const { error } = await requireSupabase().auth.signInWithPassword({ email, password });
  if (error) throw error;
}

/** Returns true when signed in straight away, false when an email must be confirmed first. */
export async function signUp(
  displayName: string,
  email: string,
  password: string,
  next = '/onboarding',
) {
  const { data, error } = await requireSupabase().auth.signUp({
    email,
    password,
    options: {
      data: { display_name: displayName },
      emailRedirectTo: `${window.location.origin}${next}`,
    },
  });
  // Same answer for a taken address, so the form does not reveal who has an account.
  if (error?.code === 'user_already_exists' || error?.code === 'email_exists') return false;
  if (error) throw error;
  return data.session !== null;
}

export async function requestPasswordReset(email: string) {
  const { error } = await requireSupabase().auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/reset-password`,
  });
  if (error) throw error;
}

export async function setNewPassword(password: string) {
  const { error } = await requireSupabase().auth.updateUser({ password });
  if (error) throw error;
}

export async function signOut() {
  await requireSupabase().auth.signOut({ scope: 'local' });
}

/**
 * Signs out here if the server no longer knows this sign-in, such as after the account was
 * deleted elsewhere. Without a clear answer, such as while offline, nothing changes.
 */
export async function endUnknownSession(): Promise<boolean> {
  try {
    const client = requireSupabase();
    const { data } = await client.auth.getSession();
    if (!data.session) return false;
    const { error } = await client.auth.getUser();
    if (![401, 403, 404].includes(error?.status ?? 0)) return false;
    await signOut();
    return true;
  } catch {
    return false;
  }
}

/** Checks the password first; the database also refuses unless the sign-in is recent. */
export async function deleteAccount(password: string) {
  const client = requireSupabase();
  const { data } = await client.auth.getSession();
  const email = data.session?.user.email;
  if (!email) throw new Error('SIGN_IN_REQUIRED');
  await signIn(email, password);
  const { error } = await client.rpc('delete_my_account');
  if (error) throw error;
  await signOut();
}

/** Why an account was suspended, in the admin's words. */
export async function fetchStatusReason(id: string) {
  const { data, error } = await requireSupabase()
    .from('profiles')
    .select('status_reason')
    .eq('id', id);
  if (error) throw error;
  return (
    z.array(z.object({ status_reason: z.string().nullable() })).parse(data)[0]?.status_reason ??
    null
  );
}

export async function setProfilePublic(id: string, value: boolean) {
  const { error } = await requireSupabase()
    .from('profiles')
    .update({ is_public: value })
    .eq('id', id);
  if (error) throw error;
}

export async function updateProfile(id: string, changes: { display_name: string; bio: string }) {
  const { error } = await requireSupabase()
    .from('profiles')
    .update({ display_name: changes.display_name, bio: changes.bio || null })
    .eq('id', id);
  if (error) throw error;
}
