/** What a new password must have. The first three match the server's own setting. */
export const passwordRules = {
  length: (value: string) => value.length >= 8,
  letters: (value: string) => /[a-z]/.test(value) && /[A-Z]/.test(value),
  number: (value: string) => /[0-9]/.test(value),
} as const;
export type PasswordRule = keyof typeof passwordRules;
export const passwordRuleNames = Object.keys(passwordRules) as PasswordRule[];

const COMMON =
  /pass ?word|qwerty|asdf|admin|welcome|letmein|iloveyou|kashmir|student|0123|1234|abcd/i;
export const strengths = ['weak', 'fair', 'good', 'strong'] as const;

/** 0 to 3. A guide for the person, not a promise: length counts most, guessable parts count against. */
export function passwordStrength(value: string): 0 | 1 | 2 | 3 {
  if (!passwordRuleNames.every((rule) => passwordRules[rule](value))) return 0;
  const varied = new Set(value).size;
  let points = 1;
  if (value.length >= 11) points += 1;
  if (value.length >= 14) points += 1;
  if (/[^A-Za-z0-9]/.test(value)) points += 1;
  if (COMMON.test(value)) points -= 2;
  if (varied < 6 || /(.)\1\1/.test(value)) points -= 1;
  return Math.min(Math.max(points, 0), 3) as 0 | 1 | 2 | 3;
}
