import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { materialTypes, type MaterialType } from '@/features/catalogue/api';
import { fileServiceUrl, requireSupabase } from '@/lib/supabase';

/** Asks the file service. It checks permission; this side only passes on who is asking. */
async function callFiles<T>(path: string, body: object, schema: z.ZodType<T>): Promise<T> {
  if (!fileServiceUrl) throw new Error('FILES_NOT_CONNECTED');
  const { data } = await requireSupabase().auth.getSession();
  if (!data.session) throw new Error('SIGN_IN_REQUIRED');
  const response = await fetch(`${fileServiceUrl.replace(/\/$/, '')}/v1/${path}`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${data.session.access_token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const json: unknown = await response.json();
  if (!response.ok) {
    const failure = z.object({ error: z.object({ code: z.string() }) }).safeParse(json);
    throw new Error(failure.data?.error.code ?? 'SERVER_ERROR');
  }
  return schema.parse(json);
}

const PDF = 'application/pdf';
/** Some phones do not say what kind of file it is. The file service looks inside it anyway. */
export const isPdf = (file: File) =>
  file.type === PDF || (file.type === '' && /\.pdf$/i.test(file.name));

export type UploadMetadata = {
  title: string;
  description?: string;
  material_type: MaterialType;
  university_id: string;
  college_id: string | null;
  subject_id: string;
  semester: number;
  exam_year: number | null;
  exam_session?: string;
  paper_code?: string;
  provenance_note?: string;
  permission_confirmed: boolean;
};

/** Plain fetch cannot report upload progress, so this uses the older request object. */
function sendFile(
  url: string,
  headers: Record<string, string>,
  file: File,
  onProgress: (part: number) => void,
) {
  return new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('PUT', url);
    for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    request.onload = () => {
      // 412: this very link already stored the file, so an earlier try did arrive.
      if (request.status < 300 || request.status === 412) resolve();
      else reject(new Error('UPLOAD_FAILED'));
    };
    request.onerror = () => reject(new Error('UPLOAD_FAILED'));
    request.send(file);
  });
}

export async function uploadMaterial(
  file: File,
  metadata: UploadMetadata,
  onProgress: (part: number) => void,
) {
  const prepared = await callFiles(
    'uploads/prepare',
    { contentType: PDF, sizeBytes: file.size, metadata },
    z.object({
      uploadId: z.string(),
      uploadUrl: z.url(),
      requiredHeaders: z.record(z.string(), z.string()),
    }),
  );
  await sendFile(prepared.uploadUrl, prepared.requiredHeaders, file, onProgress);
  await callFiles('uploads/complete', { uploadId: prepared.uploadId }, z.object({}));
}

const download = z.object({ adRequired: z.boolean(), downloadUrl: z.url().optional() });
export const prepareDownload = (
  materialId: string,
  downloadIntentId: string,
  adStepDone: boolean,
) => callFiles('downloads/prepare', { materialId, downloadIntentId, adStepDone }, download);
export const reportDownloadStarted = (downloadIntentId: string) =>
  callFiles('downloads/started', { downloadIntentId }, z.object({}));
export const fetchReviewFile = async (materialId: string) =>
  (await callFiles('admin/file', { materialId }, z.object({ downloadUrl: z.url() }))).downloadUrl;

export const cleanUpFiles = async () =>
  (await callFiles('admin/cleanup', {}, z.object({ deleted: z.number() }))).deleted;

export const reviewReasons = [
  'unreadable',
  'wrong_details',
  'duplicate',
  'no_permission',
  'personal_information',
  'other',
] as const;
export type ReviewReason = (typeof reviewReasons)[number];

const uploadOptions = z.object({
  types: z.array(z.enum(materialTypes)),
  max_bytes: z.coerce.number(),
});
const submission = z.object({
  id: z.string(),
  slug: z.string(),
  title: z.string(),
  material_type: z.enum(materialTypes),
  status: z.enum(['draft', 'pending_review', 'published', 'rejected', 'hidden', 'removed']),
  review_reason: z.enum(reviewReasons).nullable(),
  review_note: z.string().nullable(),
  created_at: z.string(),
});
const waiting = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  material_type: z.enum(materialTypes),
  subject_name: z.string(),
  college_name: z.string().nullable(),
  university_name: z.string(),
  semester: z.number(),
  exam_year: z.number().nullable(),
  exam_session: z.string().nullable(),
  paper_code: z.string().nullable(),
  provenance_note: z.string().nullable(),
  uploader_display: z.string(),
  file_size_bytes: z.coerce.number(),
  created_at: z.string(),
});
export type WaitingMaterial = z.infer<typeof waiting>;

async function rpc<T>(name: string, schema: z.ZodType<T>) {
  const { data, error } = await requireSupabase().rpc(name);
  if (error) throw error;
  return schema.parse(data);
}
// Under "account", so signing out clears them.
export const useUploadOptions = () =>
  useQuery({
    queryKey: ['account', 'upload-options'],
    queryFn: () => rpc('my_upload_options', uploadOptions),
  });
export const useSubmissions = () =>
  useQuery({
    queryKey: ['account', 'submissions'],
    queryFn: () => rpc('my_submissions', z.array(submission)),
  });
export const useReviewQueue = () =>
  useQuery({
    queryKey: ['account', 'review-queue'],
    queryFn: () => rpc('review_queue', z.array(waiting)),
  });

export async function reviewMaterial(
  id: string,
  decision: 'approve' | 'reject',
  reason: ReviewReason | null,
  note: string,
) {
  const { error } = await requireSupabase().rpc('review_material', {
    p_material: id,
    p_decision: decision,
    p_reason: reason,
    p_note: note || null,
  });
  if (error) throw error;
}
