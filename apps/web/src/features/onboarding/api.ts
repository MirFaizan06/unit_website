import type { SlotCode } from '@/features/auth/api';
import { collegeColumns, type Place } from '@/features/taxonomy/place';
import { requireSupabase } from '@/lib/supabase';

export type StudentInput = {
  place: Place;
  semester: number;
  programmeId: string | null;
  majorId: string | null;
  slots: Partial<Record<SlotCode, string>>;
  acceptTerms: boolean;
};

export async function saveStudentProfile(input: StudentInput) {
  const { college_id, college_other } = collegeColumns(input.place);
  const { error } = await requireSupabase().rpc('save_student_profile', {
    p_university_id: input.place.universityId,
    p_semester: input.semester,
    p_college_id: college_id,
    p_college_other: college_other,
    p_programme_id: input.programmeId,
    p_slots: input.slots,
    p_accept_terms: input.acceptTerms,
    p_major_subject_id: input.majorId,
  });
  if (error) throw error;
}

export type TeacherInput = {
  places: { place: Place; subjectIds: string[] }[];
  bio: string;
  acceptTerms: boolean;
};

export async function saveTeacherProfile(input: TeacherInput) {
  const { error } = await requireSupabase().rpc('save_teacher_profile', {
    p_places: input.places.map(({ place, subjectIds }) => ({
      university_id: place.universityId,
      ...collegeColumns(place),
      subject_ids: subjectIds,
    })),
    p_bio: input.bio,
    p_accept_terms: input.acceptTerms,
  });
  if (error) throw error;
}
