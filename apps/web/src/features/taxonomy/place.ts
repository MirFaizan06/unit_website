/** Where someone studies or teaches. */
export type Place = {
  universityId: string | null;
  college:
    { kind: 'listed'; id: string } | { kind: 'typed'; name: string } | { kind: 'campus' } | null;
};
export const emptyPlace: Place = { universityId: null, college: null };

type SavedPlace = {
  university_id: string;
  college_id: string | null;
  college_other: string | null;
};

export function placeFromSaved(saved: SavedPlace): Place {
  return {
    universityId: saved.university_id,
    college: saved.college_id
      ? { kind: 'listed', id: saved.college_id }
      : saved.college_other
        ? { kind: 'typed', name: saved.college_other }
        : { kind: 'campus' },
  };
}

export const collegeColumns = ({ college }: Place) => ({
  college_id: college?.kind === 'listed' ? college.id : null,
  college_other: college?.kind === 'typed' ? college.name : null,
});
