import { useQuery } from '@tanstack/react-query';
import { requireSupabase } from '@/lib/supabase';

export type SecondStep = { status: 'done' | 'setup' } | { status: 'verify'; factorId: string };

/** Admins also give a code from an authenticator app. The database refuses them without it. */
async function fetchSecondStep(): Promise<SecondStep> {
  const { mfa } = requireSupabase().auth;
  const level = await mfa.getAuthenticatorAssuranceLevel();
  if (level.error) throw level.error;
  if (level.data.currentLevel === 'aal2') return { status: 'done' };
  const factors = await mfa.listFactors();
  if (factors.error) throw factors.error;
  const app = factors.data.totp.find((factor) => factor.status === 'verified');
  return app ? { status: 'verify', factorId: app.id } : { status: 'setup' };
}
export const useSecondStep = () =>
  useQuery({ queryKey: ['account', 'second-step'], queryFn: fetchSecondStep });

export type Enrolment = { factorId: string; qrCode: string; secret: string };
export async function startSetup(): Promise<Enrolment> {
  const { mfa } = requireSupabase().auth;
  // A setup that was started and left would block a new one with the same name.
  const factors = await mfa.listFactors();
  if (factors.error) throw factors.error;
  for (const factor of factors.data.all) {
    if (factor.status !== 'unverified') continue;
    const { error } = await mfa.unenroll({ factorId: factor.id });
    if (error) throw error;
  }
  const { data, error } = await mfa.enroll({ factorType: 'totp', friendlyName: 'Authenticator' });
  if (error) throw error;
  return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
}

export async function checkCode(factorId: string, code: string) {
  const { error } = await requireSupabase().auth.mfa.challengeAndVerify({ factorId, code });
  if (error) throw error;
}
