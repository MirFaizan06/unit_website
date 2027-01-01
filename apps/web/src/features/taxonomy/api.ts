import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { slotCodes } from '@/features/auth/api';
import { requireSupabase } from '@/lib/supabase';

const named = z.object({ id: z.string(), name: z.string() });
const addressable = named.extend({ slug: z.string() });
export type Named = z.infer<typeof addressable>;
const college = addressable.extend({
  region: z.string().nullable(),
  link: z.enum(['linked', 'legacy', 'other']),
});
export type CollegeOption = z.infer<typeof college>;
const slotOption = z.object({
  slot_code: z.enum(slotCodes),
  subject_id: z.string(),
  required: z.boolean(),
});

const HOUR = 60 * 60 * 1000;

export async function fetchUniversities() {
  const { data, error } = await requireSupabase()
    .from('universities')
    .select('id,name,slug')
    .order('name');
  if (error) throw error;
  return z.array(addressable).parse(data);
}

export async function fetchSubjects() {
  const { data, error } = await requireSupabase()
    .from('subjects')
    .select('id,name,slug')
    .order('name');
  if (error) throw error;
  return z.array(addressable).parse(data);
}

export async function fetchColleges(universityId: string | null) {
  const { data, error } = await requireSupabase().rpc('colleges_for_university', {
    p_university_id: universityId,
  });
  if (error) throw error;
  return z.array(college).parse(data);
}

/** General degrees first, then those only one university offers. */
export async function fetchProgrammes() {
  const { data, error } = await requireSupabase()
    .from('programmes')
    .select('id,name,university_id,level')
    .order('name');
  if (error) throw error;
  return z
    .array(named.extend({ university_id: z.string().nullable(), level: z.string().nullable() }))
    .parse(data);
}

/** One subject if the stream decides the major, otherwise the ones to choose from. */
export async function fetchMajors(programmeId: string | null) {
  const { data, error } = await requireSupabase().rpc('majors_for_programme', {
    p_programme_id: programmeId,
  });
  if (error) throw error;
  return z.array(named).parse(data);
}

export async function fetchSlotOptions(programmeId: string, semester: number) {
  const { data, error } = await requireSupabase()
    .from('programme_subject_options')
    .select('slot_code,subject_id,required')
    .eq('programme_id', programmeId)
    .eq('semester', semester);
  if (error) throw error;
  return z.array(slotOption).parse(data);
}

export const useUniversities = () =>
  useQuery({ queryKey: ['universities'], queryFn: fetchUniversities, staleTime: HOUR });
export const useSubjects = () =>
  useQuery({ queryKey: ['subjects'], queryFn: fetchSubjects, staleTime: HOUR });
export const useColleges = (universityId: string | null, enabled = universityId !== null) =>
  useQuery({
    queryKey: ['colleges', universityId],
    queryFn: () => fetchColleges(universityId),
    enabled,
    staleTime: HOUR,
  });
export const useProgrammes = () =>
  useQuery({ queryKey: ['programmes'], queryFn: fetchProgrammes, staleTime: HOUR });
export const useMajors = (programmeId: string | null, enabled: boolean) =>
  useQuery({
    queryKey: ['majors', programmeId],
    queryFn: () => fetchMajors(programmeId),
    enabled,
    staleTime: HOUR,
  });
export const useSlotOptions = (programmeId: string | null, semester: number | null) =>
  useQuery({
    queryKey: ['slot-options', programmeId, semester],
    queryFn: () => fetchSlotOptions(programmeId ?? '', semester ?? 0),
    enabled: programmeId !== null && semester !== null,
    staleTime: HOUR,
  });
