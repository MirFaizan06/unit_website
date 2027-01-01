import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import type { Named } from '@/features/taxonomy/api';
import { rpc } from '@/lib/rpc';
import { requireSupabase } from '@/lib/supabase';

const listed = z.array(z.object({ name: z.string(), slug: z.string(), member: z.boolean() }));
export type Listed = z.infer<typeof listed>;

/** The universities and colleges with published material, without those an admin took off. */
export const useHomeInstitutions = () =>
  useQuery({
    queryKey: ['home-institutions'],
    queryFn: () =>
      rpc(
        'home_institutions',
        {},
        z.object({ shown: z.boolean(), universities: listed, colleges: listed }),
      ),
    staleTime: 5 * 60_000,
  });

/** Leaves out places without material, so nobody is sent to an empty page. The one already
 * chosen stays. If the list does not load, everything is offered. */
export function useStocked() {
  const { data, isError } = useHomeInstitutions();
  return <T extends Pick<Named, 'slug'>>(
    kind: 'universities' | 'colleges',
    items: T[] = [],
    chosen: string | null = null,
  ) =>
    items.filter(
      ({ slug }) => isError || slug === chosen || data?.[kind].some((entry) => entry.slug === slug),
    );
}

/** A place from the list, or the name somebody typed because the list does not have it. */
export type Choice = { id: string } | { typed: string } | null;
const columns = (choice: Choice) => ({
  id: choice && 'id' in choice ? choice.id : null,
  other: choice && 'typed' in choice ? choice.typed : null,
});

export type InstitutionInput = {
  kind: 'university' | 'college';
  university: Choice;
  college: Choice;
  website: string;
  contactName: string;
  contactRole: string;
  message: string;
  authorised: boolean;
  acceptTerms: boolean;
};

export async function saveInstitution(input: InstitutionInput) {
  const university = columns(input.university);
  const college = columns(input.kind === 'college' ? input.college : null);
  const { error } = await requireSupabase().rpc('save_institution_profile', {
    p_kind: input.kind,
    p_university_id: university.id,
    p_university_other: university.other,
    p_college_id: college.id,
    p_college_other: college.other,
    p_website: input.website,
    p_contact_name: input.contactName,
    p_contact_role: input.contactRole,
    p_message: input.message,
    p_authorised: input.authorised,
    p_accept_terms: input.acceptTerms,
  });
  if (error) throw error;
}
