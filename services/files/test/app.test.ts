import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DatabaseError, handle, type Deps } from '../src/app.ts';
import { createSigner } from '../src/r2.ts';

const id = '11111111-1111-4111-8111-111111111111';
const origin = 'https://app.test';
const pdf = new TextEncoder().encode('%PDF-1.7 test');
let files: Map<string, { bytes: Uint8Array; etag: string }>;
let answers: Record<string, unknown>;
let deps: Deps;

beforeEach(() => {
  files = new Map([['key', { bytes: pdf, etag: 'e1' }]]);
  answers = {
    service_begin_upload: { upload_id: id, object_key: 'key' },
    service_get_upload: { object_key: 'key', declared_bytes: pdf.length, material_id: null },
    service_finish_upload: { material_id: id, status: 'pending_review' },
    service_prepare_download: { object_key: 'key', etag: 'e1', file_name: 'a.pdf' },
    service_admin_file: { object_key: 'key', etag: 'e1', file_name: 'a.pdf' },
    service_download_started: null,
    service_begin_cleanup: ['key'],
    service_finish_cleanup: 1,
  };
  deps = {
    allowedOrigins: [origin],
    verifyToken: (token) =>
      Promise.resolve(
        token === 'good' || token === 'password-only'
          ? { id: 'user-1', secondStep: token === 'good' }
          : null,
      ),
    withinLimit: () => Promise.resolve(true),
    callDatabase: vi.fn((name: string) => {
      const answer = answers[name];
      return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
    }),
    storage: {
      signUpload: () => Promise.resolve({ url: 'https://up', expiresAt: 'soon', headers: {} }),
      signDownload: vi.fn(() => Promise.resolve({ url: 'https://down', expiresAt: 'soon' })),
      head: (key) => {
        const file = files.get(key);
        return Promise.resolve(
          file ? { size: file.bytes.length, type: undefined, etag: file.etag } : null,
        );
      },
      readStart: (key, length) =>
        Promise.resolve(files.get(key)?.bytes.slice(0, length) ?? new Uint8Array()),
      remove: (keys) => {
        for (const key of keys) files.delete(key);
        return Promise.resolve();
      },
    },
  };
});

async function call(path: string, body: unknown = {}, headers: Record<string, string> = {}) {
  const response = await handle(
    new Request(`https://files.test${path}`, {
      method: 'POST',
      headers: { authorization: 'Bearer good', origin, ...headers },
      body: JSON.stringify(body),
    }),
    deps,
  );
  const json = (await response.json()) as Record<string, unknown> & { error?: { code: string } };
  return { status: response.status, headers: response.headers, json, code: json.error?.code };
}
const upload = {
  contentType: 'application/pdf',
  sizeBytes: pdf.length,
  metadata: {
    title: 'Notes',
    material_type: 'notes',
    university_id: id,
    college_id: null,
    subject_id: id,
    semester: 1,
    exam_year: null,
    permission_confirmed: true,
  },
};
const download = { materialId: id, downloadIntentId: id };

describe('who may call', () => {
  it('slows down someone who asks too often', async () => {
    deps.withinLimit = () => Promise.resolve(false);
    expect(await call('/v1/downloads/prepare', download)).toMatchObject({
      status: 429,
      code: 'RATE_LIMITED',
    });
    expect(deps.callDatabase).not.toHaveBeenCalled();
  });

  it.each([{ authorization: '' }, { authorization: 'Bearer bad' }, { authorization: 'good' }])(
    'refuses %j before touching the database',
    async (headers) => {
      expect(await call('/v1/downloads/prepare', download, headers)).toMatchObject({
        status: 401,
        code: 'SIGN_IN_REQUIRED',
      });
      expect(deps.callDatabase).not.toHaveBeenCalled();
    },
  );

  it('refuses other websites, also in the preflight', async () => {
    const other = { origin: 'https://evil.test' };
    expect((await call('/v1/downloads/prepare', download, other)).status).toBe(403);
    const preflight = await handle(
      new Request('https://files.test/v1/uploads/prepare', { method: 'OPTIONS', headers: other }),
      deps,
    );
    expect(preflight.status).toBe(403);
    expect(preflight.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('takes the person from the token, never from the body', async () => {
    await call('/v1/downloads/started', { downloadIntentId: id, p_user: 'someone-else' });
    expect(deps.callDatabase).toHaveBeenCalledWith('service_download_started', {
      p_user: 'user-1',
      p_intent: id,
    });
  });
});

describe('uploads', () => {
  it('returns a link, but ignores a storage key chosen by the browser', async () => {
    const result = await call('/v1/uploads/prepare', { ...upload, objectKey: 'mine' });
    expect(result.json).toMatchObject({ uploadId: id, uploadUrl: 'https://up' });
    expect(JSON.stringify(vi.mocked(deps.callDatabase).mock.calls)).not.toContain('mine');
  });

  it('passes on the database’s refusal', async () => {
    answers.service_begin_upload = new DatabaseError('NOT_ALLOWED');
    expect(await call('/v1/uploads/prepare', upload)).toMatchObject({
      status: 403,
      code: 'NOT_ALLOWED',
    });
  });

  it('accepts a real PDF of the declared size', async () => {
    expect((await call('/v1/uploads/complete', { uploadId: id })).json).toEqual({
      materialId: id,
      status: 'pending_review',
    });
  });

  it.each([
    ['FILE_TYPE', '<html>123456'],
    ['FILE_SIZE', '%PDF-1.7 longer than declared'],
  ])('refuses and deletes a bad file: %s', async (code, text) => {
    files.set('key', { bytes: new TextEncoder().encode(text.padEnd(pdf.length)), etag: 'e' });
    expect(await call('/v1/uploads/complete', { uploadId: id })).toMatchObject({
      status: 400,
      code,
    });
    expect(files.has('key')).toBe(false);
  });

  it('says so when the file never arrived', async () => {
    files.clear();
    expect((await call('/v1/uploads/complete', { uploadId: id })).code).toBe('FILE_MISSING');
  });

  it('can be completed twice without creating two', async () => {
    answers.service_get_upload = { object_key: 'key', declared_bytes: 1, material_id: id };
    expect((await call('/v1/uploads/complete', { uploadId: id })).status).toBe(200);
    expect(deps.callDatabase).not.toHaveBeenCalledWith('service_finish_upload', expect.anything());
  });
});

describe('downloads', () => {
  it('shows the ad step first when it is on, and never blocks after it', async () => {
    answers.service_prepare_download = {
      ...(answers.service_prepare_download as object),
      ad_required: true,
    };
    expect((await call('/v1/downloads/prepare', download)).json).toEqual({ adRequired: true });
    const after = await call('/v1/downloads/prepare', { ...download, adStepDone: true });
    expect(after.json).toMatchObject({ downloadUrl: 'https://down' });
  });

  it('refuses unpublished material even if the ad step is claimed as done', async () => {
    answers.service_prepare_download = new DatabaseError('MATERIAL_UNAVAILABLE');
    const result = await call('/v1/downloads/prepare', { ...download, adStepDone: true });
    expect(result).toMatchObject({ status: 404, code: 'MATERIAL_UNAVAILABLE' });
    expect(deps.storage.signDownload).not.toHaveBeenCalled();
  });

  it('refuses a file that changed after review', async () => {
    files.set('key', { bytes: pdf, etag: 'swapped' });
    expect((await call('/v1/downloads/prepare', download)).code).toBe('MATERIAL_UNAVAILABLE');
    expect((await call('/v1/admin/file', { materialId: id })).code).toBe('MATERIAL_UNAVAILABLE');
  });
});

describe('failures', () => {
  it.each(['not json', '{}', '{"materialId":"x","downloadIntentId":"y"}'])(
    'refuses a malformed body: %s',
    async (text) => {
      const response = await handle(
        new Request('https://files.test/v1/downloads/prepare', {
          method: 'POST',
          headers: { authorization: 'Bearer good' },
          body: text,
        }),
        deps,
      );
      expect(response.status).toBe(400);
    },
  );

  it('never reveals internal errors', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    answers.service_prepare_download = new DatabaseError('relation "secret" does not exist');
    const result = await call('/v1/downloads/prepare', download);
    expect(result).toMatchObject({ status: 500, code: 'SERVER_ERROR' });
    expect(JSON.stringify([result.json, log.mock.calls])).not.toContain('secret');
    log.mockRestore();
  });

  it('answers a health check without signing in, and nothing else', async () => {
    const get = (path: string) => handle(new Request(`https://files.test${path}`), deps);
    expect((await get('/v1/health')).status).toBe(200);
    expect((await get('/v1/downloads/prepare')).status).toBe(405);
    expect((await get('/constructor')).status).toBe(404);
  });
});

describe('signed links', () => {
  const signer = createSigner({
    accountId: 'account',
    bucketName: 'bucket',
    accessKeyId: 'public-id',
    secret: 'very-secret',
  });

  it('fix the type and size, forbid replacing, and expire', async () => {
    const { url, headers } = await signer.signUpload('materials/a.pdf', 'application/pdf', 10);
    const query = new URL(url).searchParams;
    expect(query.get('X-Amz-SignedHeaders')).toBe('content-length;content-type;host;if-none-match');
    expect(query.get('X-Amz-Expires')).toBe('300');
    expect(headers).toEqual({ 'content-type': 'application/pdf', 'if-none-match': '*' });
    expect(url).not.toContain('very-secret');
  });

  it('download as an attachment', async () => {
    const { url } = await signer.signDownload('materials/a.pdf', 'notes.pdf', false);
    const query = new URL(url).searchParams;
    expect(query.get('response-content-disposition')).toBe('attachment; filename="notes.pdf"');
    expect(query.get('X-Amz-Expires')).toBe('120');
  });
});

describe('admin requests', () => {
  it.each(['/v1/admin/file', '/v1/admin/cleanup'])(
    'refuses %s when only a password was given',
    async (path) => {
      const headers = { authorization: 'Bearer password-only' };
      expect(await call(path, { materialId: id }, headers)).toMatchObject({ status: 403 });
      expect(deps.callDatabase).not.toHaveBeenCalled();
      expect(files.size).toBe(1);
    },
  );

  it('deletes leftover files, and forgets them only once they are gone', async () => {
    expect((await call('/v1/admin/cleanup')).json).toEqual({ deleted: 1 });
    expect(files.size).toBe(0);
    deps.storage.remove = () => Promise.reject(new Error('storage down'));
    vi.mocked(deps.callDatabase).mockClear();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect((await call('/v1/admin/cleanup')).status).toBe(500);
    expect(deps.callDatabase).toHaveBeenCalledTimes(1);
  });

  it('stops before deleting when the database refuses', async () => {
    answers.service_begin_cleanup = new DatabaseError('NOT_ALLOWED');
    expect((await call('/v1/admin/cleanup')).status).toBe(403);
    expect(files.size).toBe(1);
  });
});
