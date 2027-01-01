import { z } from 'zod';

// The security policy forbids generated code, which zod would otherwise try first. It is set here
// because this is the first file in the app that checks anything.
z.config({ jitless: true });

const optionalUrl = z.preprocess((value) => (value === '' ? undefined : value), z.url().optional());
const optionalText = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.string().min(1).optional(),
);

const schema = z
  .object({
    VITE_APP_URL: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.url().default('http://localhost:5173'),
    ),
    VITE_SUPABASE_URL: optionalUrl,
    VITE_SUPABASE_ANON_KEY: optionalText,
    VITE_R2_WORKER_BASE_URL: optionalUrl,
    /** Google Ad Manager's address for the ad, such as /1234567/before-download. */
    VITE_AD_UNIT_PATH: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z
        .string()
        .regex(/^\/\d+(,\d+)?\/[\w./-]+$/, 'Should look like /1234567/before-download')
        .optional(),
    ),
    /** A person's name. India's IT Rules ask sites with uploads to publish one. */
    VITE_GRIEVANCE_OFFICER: optionalText,
    VITE_CONTACT_EMAIL: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.email().optional(),
    ),
  })
  .refine((env) => Boolean(env.VITE_SUPABASE_URL) === Boolean(env.VITE_SUPABASE_ANON_KEY), {
    message: 'Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY together, or leave both empty.',
    path: ['VITE_SUPABASE_URL'],
  });

export type Env = z.infer<typeof schema>;

const SECRET_NAME = /SERVICE_ROLE|SECRET|PRIVATE_KEY|ACCESS_KEY/i;

/** Fails at startup, with every problem listed, instead of later on a broken request. */
export function parseEnv(source: Record<string, unknown>): Env {
  const leaked = Object.keys(source).filter(
    (name) => name.startsWith('VITE_') && SECRET_NAME.test(name),
  );
  if (leaked.length > 0) {
    throw new Error(`Secrets must not use the VITE_ prefix: ${leaked.join(', ')}`);
  }
  const result = schema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues.map(
      (issue) => `- ${issue.path.join('.')}: ${issue.message}`,
    );
    throw new Error(`Invalid environment settings:\n${problems.join('\n')}`);
  }
  return result.data;
}
