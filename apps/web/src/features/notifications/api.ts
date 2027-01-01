import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { z } from 'zod';
import { useAuth } from '@/features/auth/context';
import { badgeCodes } from '@/features/people/api';
import { rpc } from '@/lib/rpc';

const notification = z.object({
  id: z.string(),
  type: z.enum([
    'request_fulfilled',
    'request_rejected',
    'application_approved',
    'application_rejected',
    'teacher_activated',
    'teacher_deactivated',
    'institution_verified',
    'institution_rejected',
    'institution_revoked',
    'material_published',
    'material_rejected',
    'material_taken_down',
    'material_shared',
    'badge_earned',
    'announcement',
  ]),
  actor_id: z.string().nullable(),
  actor_name: z.string().nullable(),
  material_slug: z.string().nullable(),
  material_title: z.string().nullable(),
  request_title: z.string().nullable(),
  badge_code: z.enum(badgeCodes).nullable(),
  text_en: z.string().nullable(),
  text_ur: z.string().nullable(),
  unread: z.boolean(),
  created_at: z.string(),
});
export type Notification = z.infer<typeof notification>;

const unreadKey = ['account', 'unread'];

/** Also tells the server that the person was here today, which one of the badges counts. */
export function useUnread() {
  const auth = useAuth();
  const ready = auth.status === 'signedIn' && auth.account.onboarded;
  return (
    useQuery({
      queryKey: unreadKey,
      enabled: ready && auth.account.account_status === 'active',
      queryFn: () => rpc('check_in', {}, z.number()),
      staleTime: 5 * 60_000,
      refetchOnWindowFocus: true,
    }).data ?? 0
  );
}

export const useNotifications = () =>
  useQuery({
    queryKey: ['account', 'notifications'],
    queryFn: () => rpc('my_notifications', {}, z.array(notification)),
    // Otherwise a refresh would take away the "new" marks while someone is reading.
    staleTime: Infinity,
    gcTime: 0,
  });

export function useMarkRead() {
  const client = useQueryClient();
  return useCallback(
    async (until: string) => {
      await rpc('mark_notifications_read', { p_until: until }, z.unknown());
      await client.invalidateQueries({ queryKey: unreadKey });
    },
    [client],
  );
}
