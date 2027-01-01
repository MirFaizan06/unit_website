import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { requireSupabase } from '@/lib/supabase';
import type { Filters } from './filters';

export const PAGE_SIZE = 20;
export const materialTypes = ['pyq', 'notes', 'model_paper', 'mock_test'] as const;
export type MaterialType = (typeof materialTypes)[number];

export const materialCard = z.object({
  id: z.string(),
  slug: z.string(),
  title: z.string(),
  material_type: z.enum(materialTypes),
  semester: z.number(),
  exam_year: z.number().nullable(),
  exam_session: z.string().nullable(),
  subject_name: z.string(),
  college_name: z.string().nullable(),
  university_name: z.string(),
  uploader_display: z.string(),
  download_count: z.coerce.number(),
  cursor_at: z.string(),
});
export type MaterialCardData = z.infer<typeof materialCard>;

const material = materialCard.omit({ cursor_at: true }).extend({
  description: z.string().nullable(),
  course_type: z.string().nullable(),
  paper_code: z.string().nullable(),
  language_code: z.string().nullable(),
  provenance_status: z.enum(['unverified', 'source_checked', 'team_created']),
  file_size_bytes: z.coerce.number(),
  page_count: z.number().nullable(),
  published_at: z.string(),
  subject_slug: z.string(),
  college_slug: z.string().nullable(),
  university_slug: z.string(),
  /** Only when that person chose to be found. */
  uploader_id: z.string().nullable(),
});

const institution = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  region: z.string().nullable(),
});

type Cursor = { at: string; id: string } | null;

export async function searchMaterials(filters: Filters, after: Cursor, limit = PAGE_SIZE) {
  const { data, error } = await requireSupabase().rpc('search_materials', {
    p_query: filters.q || null,
    p_university: filters.university,
    p_college: filters.college,
    p_subject: filters.subject,
    p_semester: filters.semester,
    p_type: filters.type,
    p_year: filters.year,
    p_after_at: after?.at ?? null,
    p_after_id: after?.id ?? null,
    p_limit: limit,
  });
  if (error) throw error;
  return z.array(materialCard).parse(data);
}

export const useMaterials = (filters: Filters, limit = PAGE_SIZE) =>
  useInfiniteQuery({
    queryKey: ['materials', filters, limit],
    queryFn: ({ pageParam }) => searchMaterials(filters, pageParam, limit),
    initialPageParam: null as Cursor,
    getNextPageParam: (page) => {
      const last = page.at(-1);
      return last && page.length === limit ? { at: last.cursor_at, id: last.id } : null;
    },
  });

export const useMaterial = (slug: string) =>
  useQuery({
    queryKey: ['material', slug],
    queryFn: async () => {
      const { data, error } = await requireSupabase().rpc('material_by_slug', { p_slug: slug });
      if (error) throw error;
      return material.nullable().parse(data);
    },
  });

export const useInstitution = (kind: 'universities' | 'colleges', slug: string) =>
  useQuery({
    queryKey: ['institution', kind, slug],
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from(kind)
        .select('id,name,slug,region')
        .eq('slug', slug);
      if (error) throw error;
      return z.array(institution).parse(data)[0] ?? null;
    },
  });
