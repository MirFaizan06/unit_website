import type { Account } from '@/features/auth/api';

export const studentAccount: Account = {
  id: 'user-1',
  display_name: 'Asha',
  bio: null,
  account_type: 'student',
  account_status: 'active',
  is_verified: false,
  is_public: false,
  can_upload: false,
  onboarded: true,
  student: {
    university_id: 'uni-1',
    university_name: 'Uni One',
    college_id: 'col-1',
    college_name: 'GCW Baramulla',
    college_other: null,
    semester: 1,
    programme_id: null,
    programme_name: null,
    major_subject_id: 'sub-1',
    major_name: 'Botany',
    slots: {},
  },
  institution: null,
};
export const newAccount: Account = {
  ...studentAccount,
  account_type: null,
  onboarded: false,
  student: null,
};
/** A college that registered and waits for an admin. */
export const institutionAccount: Account = {
  ...newAccount,
  display_name: 'GDC Sopore',
  account_type: 'institution',
  onboarded: true,
  institution: {
    kind: 'college',
    status: 'pending',
    review_note: null,
    name: 'GDC Sopore',
    university_id: 'uni-1',
    university_other: null,
    university_name: 'Uni One',
    college_id: null,
    college_other: 'GDC Sopore',
    website: null,
    contact_name: 'Asha',
    contact_role: 'Principal',
    message: null,
  },
};
