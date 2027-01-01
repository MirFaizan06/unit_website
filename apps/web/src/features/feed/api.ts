import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { materialCard, type MaterialType } from '@/features/catalogue/api';
import type { Locale } from '@/i18n/locales';
import { rpc } from '@/lib/rpc';

const FEED_PAGE = 20;
const feedItem = materialCard.extend({
  score: z.coerce.number(),
  reasons: z.array(
    z.enum(['major', 'subject', 'semester', 'college', 'university', 'programme', 'following']),
  ),
  as_of: z.string(),
  description: z.string().nullable(),
  page_count: z.number().nullable(),
  like_count: z.coerce.number(),
  liked: z.boolean(),
  saved: z.boolean(),
  /** Only when that person can be seen by the reader. */
  uploader_id: z.string().nullable(),
  uploader_verified: z.boolean(),
});
export type FeedItem = z.infer<typeof feedItem>;
export type FeedOptions = {
  latest: boolean;
  type: MaterialType | null;
  semester: number | null;
  college: string | null;
};
type Cursor = { asOf: string; score: number; id: string } | null;

export function useFeed(options: FeedOptions) {
  const queryClient = useQueryClient();
  return useInfiniteQuery({
    queryKey: ['account', 'feed', options],
    queryFn: async ({ pageParam }) => {
      const items = await rpc(
        'my_feed',
        {
          p_as_of: pageParam?.asOf ?? null,
          p_after_score: pageParam?.score ?? null,
          p_after_id: pageParam?.id ?? null,
          p_limit: FEED_PAGE,
          p_type: options.type,
          p_semester: options.semester,
          p_college: options.college,
          p_latest: options.latest,
        },
        z.array(feedItem),
      );
      // Hands the buttons their state, so they do not each ask the server for it.
      for (const { id, liked, like_count, saved } of items) {
        queryClient.setQueryData(['account', 'reaction', id], { liked, like_count, own: false });
        queryClient.setQueryData(['account', 'is-saved', id], saved);
      }
      return items;
    },
    initialPageParam: null as Cursor,
    getNextPageParam: (page) => {
      const last = page.at(-1);
      return last && page.length === FEED_PAGE
        ? { asOf: last.as_of, score: last.score, id: last.id }
        : null;
    },
  });
}

/** Used for "not for me" (with a material) and for bringing everything back (without). */
export function useFeedChange() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (material: string | null) =>
      material
        ? rpc('dismiss_material', { p_material: material }, z.unknown())
        : rpc('reset_feed', {}, z.unknown()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['account', 'feed'] }),
  });
}

export type LibraryKind = 'saved' | 'downloaded';
export const useLibrary = (kind: LibraryKind) =>
  useQuery({
    queryKey: ['account', 'library', kind],
    queryFn: () => rpc('my_library', { p_kind: kind }, z.array(materialCard)),
    // Saving and downloading happen on other pages, so look again on every visit.
    refetchOnMount: 'always',
  });

export function useSaved(materialId: string, enabled: boolean) {
  const queryClient = useQueryClient();
  const key = ['account', 'is-saved', materialId];
  const saved = useQuery({
    queryKey: key,
    enabled,
    queryFn: () => rpc('is_saved', { p_material: materialId }, z.boolean()),
  });
  const change = useMutation({
    mutationFn: (next: boolean) =>
      rpc('set_saved', { p_material: materialId, p_saved: next }, z.boolean()),
    // Shows the result at once and takes it back if the server refuses.
    onMutate: async (next) => {
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData(key, next);
    },
    onError: (_error, next) => queryClient.setQueryData(key, !next),
  });
  return { saved: saved.data, change };
}

export const useQuote = (locale: Locale) =>
  useQuery({
    queryKey: ['account', 'quote', locale],
    queryFn: () =>
      rpc(
        'quote_of_the_day',
        { p_language: locale },
        z.object({ text: z.string(), attribution: z.string().nullable() }).nullable(),
      ),
  });
