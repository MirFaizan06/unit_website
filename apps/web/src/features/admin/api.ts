import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { z } from 'zod';
import { errorKey } from '@/features/auth/errors';
import { materialTypes } from '@/features/catalogue/api';
import { reviewReasons } from '@/features/files/api';
import { badgeCodes } from '@/features/people/api';
import { requireSupabase } from '@/lib/supabase';

export async function callAdmin(name: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await requireSupabase().rpc(name, args);
  if (error) throw error;
  return data;
}
// Under "account", so signing out clears everything an admin saw.
function useAdminQuery<T>(name: string, args: Record<string, unknown>, schema: z.ZodType<T>) {
  return useQuery({
    queryKey: ['account', 'admin', name, args],
    queryFn: async () => schema.parse(await callAdmin(name, args)),
  });
}

/** Runs one change at a time, then refreshes what admins and visitors see. */
export function useAdminAction() {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<ReturnType<typeof errorKey> | null>(null);
  async function run(name: string, args: Record<string, unknown>) {
    if (pending) return false;
    setPending(true);
    setFailure(null);
    try {
      await callAdmin(name, args);
      void queryClient.invalidateQueries();
      return true;
    } catch (error) {
      setFailure(errorKey(error));
      return false;
    } finally {
      setPending(false);
    }
  }
  return { pending, failure, run };
}

const overview = z.object({
  pending_review: z.coerce.number(),
  teachers_waiting: z.coerce.number(),
  applications: z.coerce.number(),
  institutions_waiting: z.coerce.number().default(0),
  reports: z.coerce.number(),
  published: z.coerce.number(),
  contributors: z.coerce.number(),
  storage_bytes: z.coerce.number(),
});
export const useOverview = () => useAdminQuery('admin_overview', {}, overview);

export const peopleFilters = [
  'all',
  'teachers_waiting',
  'teachers',
  'uploaders',
  'suspended',
  'admins',
] as const;
export type PeopleFilter = (typeof peopleFilters)[number];
const accountType = z.enum(['student', 'teacher', 'admin', 'institution']).nullable();
const accountStatus = z.enum(['active', 'suspended', 'deleted']);
const activation = z.enum(['pending_activation', 'active', 'inactive', 'suspended']).nullable();
const person = z.object({
  id: z.string(),
  display_name: z.string(),
  email: z.string().nullable(),
  account_type: accountType,
  account_status: accountStatus,
  activation_status: activation,
  is_verified: z.boolean(),
  can_upload: z.boolean(),
  created_at: z.string(),
});
export type Person = z.infer<typeof person>;
const personDetail = person.extend({
  bio: z.string().nullable(),
  professional_bio: z.string().nullable(),
  status_reason: z.string().nullable(),
  semester: z.number().nullable(),
  places: z.array(z.string()),
  uploads: z.coerce.number(),
  history: z.array(
    z.object({ status: accountStatus, reason: z.string().nullable(), at: z.string() }),
  ),
});
export const usePeople = (query: string, filter: PeopleFilter) =>
  useAdminQuery('admin_users', { p_query: query || null, p_filter: filter }, z.array(person));
export const usePerson = (id: string) =>
  useAdminQuery('admin_user', { p_user: id }, personDetail.nullable());

const application = z.object({
  id: z.string(),
  student_id: z.string(),
  display_name: z.string(),
  reason: z.string(),
  sample_reference: z.string().nullable(),
  subjects: z.array(z.string()),
  created_at: z.string(),
});
export type Application = z.infer<typeof application>;
export const useApplications = () => useAdminQuery('admin_applications', {}, z.array(application));

export const institutionStatuses = ['pending', 'verified', 'rejected', 'revoked'] as const;
export type InstitutionStatus = (typeof institutionStatuses)[number];
const registration = z.object({
  id: z.string(),
  kind: z.enum(['university', 'college']),
  name: z.string(),
  university_name: z.string().nullable(),
  university_other: z.string().nullable(),
  college_other: z.string().nullable(),
  website: z.string().nullable(),
  contact_name: z.string(),
  contact_role: z.string(),
  message: z.string().nullable(),
  status: z.enum(institutionStatuses),
  review_note: z.string().nullable(),
  email: z.string().nullable(),
  account_status: accountStatus,
  uploads: z.coerce.number(),
  updated_at: z.string(),
});
export type Registration = z.infer<typeof registration>;
export const useRegistrations = (status: InstitutionStatus) =>
  useAdminQuery('admin_institutions', { p_status: status }, z.array(registration));

const homeEntry = z.object({
  kind: z.enum(['university', 'college']),
  id: z.string(),
  name: z.string(),
  on_home: z.boolean(),
});
export type HomeEntry = z.infer<typeof homeEntry>;
export const useHomeList = () =>
  useAdminQuery(
    'admin_home_list',
    {},
    z.object({ shown: z.boolean(), entries: z.array(homeEntry) }),
  );

const reportReasons = [
  'wrong_details',
  'duplicate',
  'unreadable',
  'no_permission',
  'personal_information',
  'misleading',
  'other',
] as const;
const report = z.object({
  id: z.string(),
  material_id: z.string(),
  slug: z.string(),
  title: z.string(),
  material_type: z.enum(materialTypes),
  reason_code: z.enum(reportReasons),
  details: z.string().nullable(),
  reporter: z.string(),
  open_reports: z.coerce.number(),
  created_at: z.string(),
});
export type Report = z.infer<typeof report>;
export const useReports = () => useAdminQuery('admin_reports', {}, z.array(report));

export const materialStatuses = [
  'published',
  'pending_review',
  'hidden',
  'removed',
  'rejected',
] as const;
export type MaterialStatus = (typeof materialStatuses)[number];
const adminMaterial = z.object({
  id: z.string(),
  slug: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  material_type: z.enum(materialTypes),
  status: z.enum(['draft', ...materialStatuses]),
  university_id: z.string(),
  college_id: z.string().nullable(),
  subject_id: z.string(),
  subject_name: z.string(),
  university_name: z.string(),
  semester: z.number(),
  exam_year: z.number().nullable(),
  exam_session: z.string().nullable(),
  paper_code: z.string().nullable(),
  provenance_status: z.enum(['unverified', 'source_checked', 'team_created']),
  uploader_display: z.string(),
  review_reason: z.enum(reviewReasons).nullable(),
  created_at: z.string(),
});
export type AdminMaterial = z.infer<typeof adminMaterial>;
export const useAdminMaterials = (query: string, status: MaterialStatus | '') =>
  useAdminQuery(
    'admin_materials',
    { p_query: query || null, p_status: status || null },
    z.array(adminMaterial),
  );

const auditEntry = z.object({
  id: z.string(),
  admin: z.string().nullable(),
  action: z.string(),
  metadata: z
    .object({
      name: z.string(),
      reason: z.string(),
      changes: z.record(z.string(), z.unknown()),
    })
    .partial(),
  created_at: z.string(),
});
export type AuditEntry = z.infer<typeof auditEntry>;
export const useAudit = (before: string | null) =>
  useAdminQuery('admin_audit', { p_before: before }, z.array(auditEntry));

export const listTables = {
  university: 'universities',
  college: 'colleges',
  subject: 'subjects',
} as const;
export type ListKind = keyof typeof listTables;
const entry = z.object({
  id: z.string(),
  name: z.string(),
  status: z.enum(['active', 'inactive']),
  aliases: z.array(z.string()).optional(),
});
export type ListEntry = z.infer<typeof entry>;
export const useList = (kind: ListKind) =>
  useQuery({
    queryKey: ['account', 'admin', 'list', kind],
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from(listTables[kind])
        .select(kind === 'college' ? 'id,name,status,aliases' : 'id,name,status')
        .order('name');
      if (error) throw error;
      return z.array(entry).parse(data);
    },
  });

const link = z.object({
  university_id: z.string(),
  relationship: z.string(),
  valid_to: z.string().nullable(),
  source_note: z.string().nullable(),
});
export const useLinks = (collegeId: string) =>
  useQuery({
    queryKey: ['account', 'admin', 'links', collegeId],
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from('college_university_mappings')
        .select('university_id,relationship,valid_to,source_note')
        .eq('college_id', collegeId);
      if (error) throw error;
      const today = new Date().toISOString().slice(0, 10);
      return z
        .array(link)
        .parse(data)
        .filter(
          (item) =>
            item.relationship !== 'legacy_cohort_affiliation' &&
            (item.valid_to === null || item.valid_to.slice(0, 10) >= today),
        );
    },
  });

const quote = z.object({
  id: z.string(),
  quote_text: z.string(),
  attribution: z.string().nullable(),
  language_code: z.enum(['en', 'ur']),
  active: z.boolean(),
  display_date: z.string().nullable(),
});
export type AdminQuote = z.infer<typeof quote>;
export const useQuotes = () => useAdminQuery('admin_quotes', {}, z.array(quote));

const announcement = z.object({
  id: z.string(),
  text_en: z.string(),
  text_ur: z.string().nullable(),
  active: z.boolean(),
  created_at: z.string(),
});
export type Announcement = z.infer<typeof announcement>;
const adminBadge = z.object({
  code: z.enum(badgeCodes),
  threshold: z.number(),
  active: z.boolean(),
  holders: z.number(),
});
export type AdminBadge = z.infer<typeof adminBadge>;
export const useCommunity = () =>
  useAdminQuery(
    'admin_community',
    {},
    z.object({ announcements: z.array(announcement), badges: z.array(adminBadge) }),
  );
