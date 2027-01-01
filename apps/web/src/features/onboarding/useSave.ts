import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { errorKey } from '@/features/auth/errors';

/** Runs a save, then refreshes the account so guards and pages see the new state. */
export function useSave() {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<ReturnType<typeof errorKey> | null>(null);
  async function save(action: () => Promise<void>, onSaved?: () => void) {
    if (pending) return;
    setPending(true);
    setFailure(null);
    try {
      await action();
      await queryClient.invalidateQueries({ queryKey: ['account'] });
      onSaved?.();
    } catch (error) {
      setFailure(errorKey(error));
    } finally {
      setPending(false);
    }
  }
  return { pending, failure, save };
}
