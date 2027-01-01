import { z } from 'zod';

/** What the service needs from outside. Production uses Supabase and R2; tests and local
 * development use stand-ins, so the same checks run everywhere. */
export type Deps = {
  allowedOrigins: string[];
  /** Who is asking, or null when the token is not valid. `secondStep` means they also gave a
   * code from their phone when signing in. */
  verifyToken: (token: string) => Promise<{ id: string; secondStep: boolean } | null>;
  /** False when this person asked too often in the last minute. */
  withinLimit: (user: string) => Promise<boolean>;
  /** Calls a database function. Throws DatabaseError with a short code when it refuses. */
  callDatabase: (name: string, args: Record<string, unknown>) => Promise<unknown>;
  storage: {
    signUpload: (key: string, type: string, size: number) => Promise<SignedUpload>;
    signDownload: (key: string, fileName: string, inline: boolean) => Promise<SignedLink>;
    head: (key: string) => Promise<{ size: number; type: string | undefined; etag: string } | null>;
    readStart: (key: string, length: number) => Promise<Uint8Array>;
    remove: (keys: string[]) => Promise<void>;
  };
};
export type SignedLink = { url: string; expiresAt: string };
export type SignedUpload = SignedLink & { headers: Record<string, string> };

export class DatabaseError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}
class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

/** Refusals the interface may explain. Anything else is reported as SERVER_ERROR. */
const refusals: Record<string, number> = {
  NOT_ALLOWED: 403,
  TYPE_NOT_ALLOWED: 403,
  UPLOAD_UNKNOWN: 404,
  MATERIAL_UNAVAILABLE: 404,
  UPLOAD_EXPIRED: 410,
  RATE_LIMITED: 429,
  DETAILS_INVALID: 400,
  UNIVERSITY_REQUIRED: 400,
  COLLEGE_INVALID: 400,
  SUBJECT_INVALID: 400,
  PERMISSION_REQUIRED: 400,
  FILE_TYPE: 400,
  FILE_SIZE: 400,
};

const uuid = z.guid();
const uploadBody = z.object({
  contentType: z.string().max(100),
  sizeBytes: z.number().int().positive(),
  metadata: z.object({
    title: z.string().max(200),
    description: z.string().max(1000).optional(),
    material_type: z.string().max(20),
    university_id: uuid,
    college_id: uuid.nullable(),
    subject_id: uuid,
    semester: z.number().int(),
    exam_year: z.number().int().nullable(),
    exam_session: z.string().max(60).optional(),
    paper_code: z.string().max(40).optional(),
    provenance_note: z.string().max(500).optional(),
    permission_confirmed: z.boolean(),
  }),
});
const completeBody = z.object({ uploadId: uuid });
const downloadBody = z.object({
  materialId: uuid,
  downloadIntentId: uuid,
  /** Set once the ad space has been shown, or could not be. It is not proof of anything:
   * an ad may support a download but never decides whether someone is allowed one. */
  adStepDone: z.boolean().default(false),
});
const startedBody = z.object({ downloadIntentId: uuid });
const adminFileBody = z.object({ materialId: uuid });

const startedUpload = z.object({ upload_id: uuid, object_key: z.string() });
const savedUpload = z.object({
  object_key: z.string(),
  declared_bytes: z.number(),
  material_id: uuid.nullable(),
});
const finishedUpload = z.object({ material_id: uuid, status: z.string() });
const storedFile = z.object({
  object_key: z.string(),
  etag: z.string(),
  file_name: z.string(),
  ad_required: z.boolean().default(false),
});

const MAX_BODY = 20_000;

async function readBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const text = await request.text();
  if (text.length > MAX_BODY) throw new ApiError(413, 'DETAILS_INVALID');
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ApiError(400, 'DETAILS_INVALID');
  }
  const result = schema.safeParse(json);
  if (!result.success) throw new ApiError(400, 'DETAILS_INVALID');
  return result.data;
}

type Route = (request: Request, user: string, deps: Deps) => Promise<object>;

const prepareUpload: Route = async (request, user, { callDatabase, storage }) => {
  const body = await readBody(request, uploadBody);
  const started = startedUpload.parse(
    await callDatabase('service_begin_upload', {
      p_user: user,
      p_content_type: body.contentType,
      p_size: body.sizeBytes,
      p_metadata: body.metadata,
    }),
  );
  const signed = await storage.signUpload(started.object_key, body.contentType, body.sizeBytes);
  return {
    uploadId: started.upload_id,
    uploadUrl: signed.url,
    expiresAt: signed.expiresAt,
    requiredHeaders: signed.headers,
  };
};

const completeUpload: Route = async (request, user, { callDatabase, storage }) => {
  const { uploadId } = await readBody(request, completeBody);
  const upload = savedUpload.parse(
    await callDatabase('service_get_upload', { p_user: user, p_upload: uploadId }),
  );
  if (upload.material_id) return { materialId: upload.material_id, status: 'pending_review' };

  const file = await storage.head(upload.object_key);
  if (!file) throw new ApiError(409, 'FILE_MISSING');
  let problem: string | null = null;
  if (file.size !== upload.declared_bytes) problem = 'FILE_SIZE';
  else {
    // The name and type sent by the browser prove nothing, so look at the file itself.
    const start = await storage.readStart(upload.object_key, 5);
    if (new TextDecoder().decode(start) !== '%PDF-') problem = 'FILE_TYPE';
  }
  if (problem) {
    await storage.remove([upload.object_key]);
    throw new ApiError(400, problem);
  }
  const done = finishedUpload.parse(
    await callDatabase('service_finish_upload', {
      p_user: user,
      p_upload: uploadId,
      p_size: file.size,
      p_etag: file.etag,
    }),
  );
  return { materialId: done.material_id, status: done.status };
};

/** Signs a link only if the stored file is still the one that was checked and reviewed. */
async function linkTo(file: z.infer<typeof storedFile>, inline: boolean, { storage }: Deps) {
  const current = await storage.head(file.object_key);
  if (!current || current.etag !== file.etag) throw new ApiError(404, 'MATERIAL_UNAVAILABLE');
  const link = await storage.signDownload(file.object_key, file.file_name, inline);
  return { downloadUrl: link.url, expiresAt: link.expiresAt, fileName: file.file_name };
}

const prepareDownload: Route = async (request, user, deps) => {
  const body = await readBody(request, downloadBody);
  const file = storedFile.parse(
    await deps.callDatabase('service_prepare_download', {
      p_user: user,
      p_material: body.materialId,
      p_intent: body.downloadIntentId,
    }),
  );
  if (file.ad_required && !body.adStepDone) return { adRequired: true };
  return { adRequired: false, ...(await linkTo(file, false, deps)) };
};

const downloadStarted: Route = async (request, user, { callDatabase }) => {
  const { downloadIntentId } = await readBody(request, startedBody);
  await callDatabase('service_download_started', { p_user: user, p_intent: downloadIntentId });
  return {};
};

const adminFile: Route = async (request, user, deps) => {
  const { materialId } = await readBody(request, adminFileBody);
  const file = await deps.callDatabase('service_admin_file', {
    p_user: user,
    p_material: materialId,
  });
  if (!file) throw new ApiError(404, 'MATERIAL_UNAVAILABLE');
  return linkTo(storedFile.parse(file), true, deps);
};

/** Deletes files that belong to nothing any more. Started by an admin, never on a timer. */
const cleanUp: Route = async (_request, user, { callDatabase, storage }) => {
  const keys = z
    .array(z.string())
    .parse(await callDatabase('service_begin_cleanup', { p_user: user }));
  if (keys.length > 0) await storage.remove(keys);
  // Only now are they forgotten: if deleting failed, the next run tries them again.
  await callDatabase('service_finish_cleanup', { p_user: user, p_keys: keys });
  return { deleted: keys.length };
};

const routes: Record<string, Route> = {
  '/v1/uploads/prepare': prepareUpload,
  '/v1/uploads/complete': completeUpload,
  '/v1/downloads/prepare': prepareDownload,
  '/v1/downloads/started': downloadStarted,
  '/v1/admin/file': adminFile,
  '/v1/admin/cleanup': cleanUp,
};

export async function handle(request: Request, deps: Deps): Promise<Response> {
  const requestId = crypto.randomUUID();
  const origin = request.headers.get('origin');
  const headers = new Headers({
    'content-type': 'application/json',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'x-request-id': requestId,
    vary: 'origin',
  });
  const known = origin !== null && deps.allowedOrigins.includes(origin);
  if (known) {
    headers.set('access-control-allow-origin', origin);
    headers.set('access-control-allow-headers', 'authorization, content-type');
    headers.set('access-control-allow-methods', 'POST, GET');
    headers.set('access-control-max-age', '3600');
  }
  const reply = (status: number, body: object) =>
    new Response(JSON.stringify(body), { status, headers });
  const refuse = (status: number, code: string) =>
    reply(status, { error: { code, message: code, requestId } });

  if (request.method === 'OPTIONS') {
    headers.delete('content-type');
    return new Response(null, { status: known ? 204 : 403, headers });
  }
  if (origin !== null && !known) return refuse(403, 'NOT_ALLOWED');

  const { pathname } = new URL(request.url);
  if (pathname === '/v1/health' && request.method === 'GET') return reply(200, { ok: true });
  const route = Object.hasOwn(routes, pathname) ? routes[pathname] : undefined;
  if (!route) return refuse(404, 'NOT_FOUND');
  if (request.method !== 'POST') return refuse(405, 'NOT_FOUND');

  try {
    const token = /^Bearer (\S+)$/.exec(request.headers.get('authorization') ?? '')?.[1];
    const user = token ? await deps.verifyToken(token) : null;
    if (!user) return refuse(401, 'SIGN_IN_REQUIRED');
    if (!(await deps.withinLimit(user.id))) return refuse(429, 'RATE_LIMITED');
    // The database checks that this is an admin; the second step is only visible here.
    if (pathname.startsWith('/v1/admin/') && !user.secondStep) return refuse(403, 'NOT_ALLOWED');
    return reply(200, await route(request, user.id, deps));
  } catch (error) {
    if (error instanceof ApiError) return refuse(error.status, error.code);
    if (error instanceof DatabaseError && Object.hasOwn(refusals, error.code)) {
      return refuse(refusals[error.code] ?? 400, error.code);
    }
    // Only the id and the kind of failure: no tokens, links or personal data in logs.
    console.error(requestId, pathname, error instanceof Error ? error.name : 'unknown');
    return refuse(500, 'SERVER_ERROR');
  }
}
