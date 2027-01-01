import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { z } from 'zod';
import { materialCard, PAGE_SIZE } from '@/features/catalogue/api';
import { rpc } from '@/lib/rpc';

export const badgeCodes = [
  'first_contribution',
  'helpful_contributor',
  'trusted_contributor',
  'dedicated_learner',
  'community_supporter',
] as const;

const person = z.object({
  id: z.string(),
  display_name: z.string(),
  account_type: z.enum(['student', 'teacher', 'admin', 'institution']),
  is_verified: z.boolean(),
  university_name: z.string().nullable(),
  following: z.boolean(),
});
export type PersonCard = z.infer<typeof person>;
const badge = z.object({ code: z.enum(badgeCodes), threshold: z.number(), awarded_at: z.string() });
export type Badge = z.infer<typeof badge>;
const profile = person.extend({
  bio: z.string().nullable(),
  is_public: z.boolean(),
  followers: z.number(),
  following_count: z.number(),
  published: z.number(),
  badges: z.array(badge),
});

export const peopleKinds = ['following', 'followers', 'blocked'] as const;
export type PeopleKind = (typeof peopleKinds)[number];

export const usePeople = (kind: PeopleKind) =>
  useQuery({
    queryKey: ['account', 'people', kind],
    queryFn: () => rpc('my_people', { p_kind: kind }, z.array(person)),
  });
export const MIN_NAME = 2;
export const useFindPeople = (query: string) =>
  useQuery({
    queryKey: ['account', 'people', 'find', query],
    enabled: query.length >= MIN_NAME,
    queryFn: () => rpc('find_people', { p_query: query }, z.array(person)),
  });

const isId = (value: string) => /^[0-9a-f-]{36}$/i.test(value);
export const usePerson = (id: string) =>
  useQuery({
    queryKey: ['account', 'person', id],
    // A mistyped address is an unknown person, not a failure.
    queryFn: () =>
      isId(id) ? rpc('person_profile', { p_user: id }, profile.nullable()) : Promise.resolve(null),
  });

/** One person's published material, or everything from the people you follow. */
export const usePeopleMaterials = (id: string | null) =>
  useInfiniteQuery({
    queryKey: ['account', 'people-materials', id],
    queryFn: ({ pageParam }) =>
      rpc(
        'people_materials',
        { p_user: id, p_after_at: pageParam?.at ?? null, p_after_id: pageParam?.id ?? null },
        z.array(materialCard),
      ),
    initialPageParam: null as { at: string; id: string } | null,
    getNextPageParam: (page) => {
      const last = page.at(-1);
      return last && page.length === PAGE_SIZE ? { at: last.cursor_at, id: last.id } : null;
    },
  });

const refresh = (client: QueryClient) =>
  Promise.all(
    ['people', 'person', 'people-materials', 'feed', 'notifications', 'unread'].map((name) =>
      client.invalidateQueries({ queryKey: ['account', name] }),
    ),
  );
export function useFollow(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (on: boolean) => rpc('set_following', { p_user: id, p_following: on }, z.boolean()),
    onSuccess: () => refresh(client),
  });
}
export function useBlock(id: string, onDone?: () => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (on: boolean) => rpc('set_blocked', { p_user: id, p_blocked: on }, z.boolean()),
    onSuccess: () => {
      // First, because the refresh takes a blocked person's page away.
      onDone?.();
      return refresh(client);
    },
  });
}
