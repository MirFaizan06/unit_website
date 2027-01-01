import { useState, type SubmitEvent } from 'react';
import type { z } from 'zod';
import { errorKey } from '@/features/auth/errors';

type FieldErrors<T> = Partial<Record<keyof T, string>>;

/** Validates a plain HTML form with a schema, then runs the action once at a time. */
export function useForm<T extends Record<string, unknown>>(
  schema: z.ZodType<T>,
  action: (values: T) => Promise<void>,
) {
  const [errors, setErrors] = useState<FieldErrors<T>>({});
  const [failure, setFailure] = useState<ReturnType<typeof errorKey> | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const result = schema.safeParse(Object.fromEntries(new FormData(form)));
    setFailure(null);
    if (!result.success) {
      const next: FieldErrors<T> = {};
      for (const issue of result.error.issues) {
        const name = issue.path[0] as keyof T;
        next[name] ??= issue.message;
      }
      setErrors(next);
      const first = form.elements.namedItem(String(Object.keys(next)[0]));
      if (first instanceof HTMLElement) first.focus();
      return;
    }
    setErrors({});
    setPending(true);
    try {
      await action(result.data);
    } catch (error) {
      setFailure(errorKey(error));
    } finally {
      setPending(false);
    }
  }

  return { errors, failure, pending, onSubmit };
}
