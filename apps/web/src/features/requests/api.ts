import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { materialTypes } from '@/features/catalogue/api';
import { requireSupabase } from '@/lib/supabase';

const PAGE = 20;
export const requestScopes = ['open', 'mine', 'fulfilled'] as const;
export type RequestScope = (typeof requestScopes)[number];

const request = z.object({
  id: z.string(),
  title: z.string(),
  material_type: z.enum(materialTypes),
  status: z.enum(['open', 'fulfilled', 'closed', 'rejected']),
  subject_name: z.string(),
  college_name: z.string().nullable(),
  university_name: z.string(),
  semester: z.number(),
  exam_year: z.number().nullable(),
  details: z.string().nullable(),
  mine: z.boolean(),
  resolution_note: z.string().nullable(),
  material_slug: z.string().nullable(),
  material_title: z.string().nullable(),
  cursor_at: z.string(),
});
export type MaterialRequest = z.infer<typeof request>;
type Cursor = { at: string; id: string } | null;

export const useRequests = (scope: RequestScope) =>
  useInfiniteQuery({
    queryKey: ['account', 'requests', scope],
    queryFn: async ({ pageParam }) => {
      const { data, error } = await requireSupabase().rpc('list_requests', {
        p_scope: scope,
        p_after_at: pageParam?.at ?? null,
        p_after_id: pageParam?.id ?? null,
      });
      if (error) throw error;
      return z.array(request).parse(data);
    },
    initialPageParam: null as Cursor,
    getNextPageParam: (page) => {
      const last = page.at(-1);
      return last && page.length === PAGE ? { at: last.cursor_at, id: last.id } : null;
    },
  });

const similar = z.object({ title: z.string(), material_type: z.enum(materialTypes) });
const suggestions = z.object({
  materials: z.array(similar.extend({ slug: z.string() })),
  requests: z.array(similar),
});

/** What already exists for this course, so people do not ask for it again. */
export const useSuggestions = (
  university: string | null,
  subject: string | null,
  semester: number | null,
) =>
  useQuery({
    queryKey: ['account', 'request-suggestions', university, subject, semester],
    enabled: Boolean(university && subject && semester),
    queryFn: async () => {
      const { data, error } = await requireSupabase().rpc('request_suggestions', {
        p_university: university,
        p_subject: subject,
        p_semester: semester,
      });
      if (error) throw error;
      return suggestions.parse(data);
    },
  });

/** Takes a pasted link to a material, or just its last part. */
export function materialSlug(value: string) {
  const text = value.trim();
  return (
    /\/materials\/([a-z0-9-]+)/.exec(text)?.[1] ??
    (/^[a-z0-9]+(-[a-z0-9]+)*$/.test(text) ? text : null)
  );
}
