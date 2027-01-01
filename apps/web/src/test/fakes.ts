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
  teacher: null,
  institution: null,
};
export const newAccount: Account = {
  ...studentAccount,
  account_type: null,
  onboarded: false,
  student: null,
};
