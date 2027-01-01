import type { SlotCode } from '@/features/auth/api';

/** Matches private.slots_for_semester in the database, which has the final say. */
export function slotsForSemester(semester: number | null): SlotCode[] {
  if (semester === null || semester < 1 || semester > 10) return [];
  if (semester <= 2) return ['MINOR', 'VAC1', 'VAC2', 'MD', 'AEC', 'SKILL'];
  if (semester === 3) return ['MINOR', 'MD', 'AEC', 'SKILL'];
  // CT 1 to CT 3 are paper titles, and there is no list of them yet.
  return ['MINOR'];
}
