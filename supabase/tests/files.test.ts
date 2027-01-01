import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, queryAs, seedSql } from './database';

let db: PGlite;
let admin: string;
let teacher: string;
let student: string;
let details: Record<string, unknown>;

async function person(type: string) {
  const { rows } = await db.query<{ id: string }>(
    `insert into auth.users default values returning id`,
  );
  const id = rows[0]!.id;
  await db.query(`update profiles set account_type = $2, display_name = $2 where id = $1`, [
    id,
    type,
  ]);
  return id;
}
async function service<T = Record<string, unknown>>(fn: string, ...args: unknown[]) {
  const list = args.map((_, index) => `$${index + 1}`).join(', ');
  const { rows } = await db.query<{ r: T }>(
    `select ${fn}(${list}) r`,
    args.map((arg) => (arg && typeof arg === 'object' ? JSON.stringify(arg) : arg)),
  );
  return rows[0]!.r;
}
const begin = (user: string, changes: object = {}, size = 1000, type = 'application/pdf') =>
  service<{ upload_id: string; object_key: string }>('service_begin_upload', user, type, size, {
    ...details,
    ...changes,
  });
async function submit(user: string, changes: object = {}) {
  const { upload_id } = await begin(user, changes);
  const done = await service<{ material_id: string }>(
    'service_finish_upload',
    user,
    upload_id,
    1000,
    'etag',
  );
  return done.material_id;
}
const review = (user: string, id: string, decision: string, reason: string | null = null) =>
  queryAs(db, user, `select review_material($1, $2, $3)`, [id, decision, reason]);
const material = async (id: string) =>
  (
    await db.query<{ status: string; download_count: number; uploader_display: string }>(
      `select * from materials where id = $1`,
      [id],
    )
  ).rows[0]!;

beforeAll(async () => {
  db = await createDatabase();
  await db.exec(seedSql());
  const { rows } = await db.query<Record<string, string>>(
    `select (select id from universities limit 1) university_id,
      (select id from colleges limit 1) college_id, (select id from subjects limit 1) subject_id`,
  );
  details = {
    ...rows[0],
    title: 'Unit 1 notes',
    material_type: 'notes',
    semester: 1,
    permission_confirmed: true,
  };
}, 60_000);

beforeEach(async () => {
  admin = await person('admin');
  teacher = await person('teacher');
  student = await person('student');
  await db.query(
    `insert into teacher_profiles (user_id, activation_status) values ($1, 'active')`,
    [teacher],
  );
});

describe('uploading', () => {
  it('goes to review, under an unguessable key that names nobody', async () => {
    const { upload_id, object_key } = await begin(teacher);
    expect(object_key).toMatch(/^materials\/\d{4}\/[0-9a-f-]{36}\/original\.pdf$/);
    const first = await service('service_finish_upload', teacher, upload_id, 1000, 'e');
    expect(first).toMatchObject({ status: 'pending_review' });
    // A repeated call must not create a second material.
    expect(await service('service_finish_upload', teacher, upload_id, 1000, 'e')).toEqual(first);
  });

  it('is refused to people without permission', async () => {
    await expect(begin(student)).rejects.toThrow('NOT_ALLOWED');
    await db.query(
      `update teacher_profiles set activation_status = 'pending_activation' where user_id = $1`,
      [teacher],
    );
    await expect(begin(teacher)).rejects.toThrow('NOT_ALLOWED');
  });

  it('is refused if permission is withdrawn between start and finish', async () => {
    const { upload_id } = await begin(teacher);
    await db.query(`update profiles set account_status = 'suspended' where id = $1`, [teacher]);
    await expect(service('service_finish_upload', teacher, upload_id, 1000, 'e')).rejects.toThrow(
      'NOT_ALLOWED',
    );
  });

  it.each<[string, object, number, string]>([
    ['TYPE_NOT_ALLOWED', { material_type: 'mock_test' }, 1000, 'application/pdf'],
    ['TYPE_NOT_ALLOWED', { material_type: 'pyq' }, 1000, 'application/pdf'],
    ['DETAILS_INVALID', { title: ' x ' }, 1000, 'application/pdf'],
    ['DETAILS_INVALID', { semester: 11 }, 1000, 'application/pdf'],
    ['DETAILS_INVALID', { semester: 'one' }, 1000, 'application/pdf'],
    ['DETAILS_INVALID', { exam_year: 1800 }, 1000, 'application/pdf'],
    ['DETAILS_INVALID', { subject_id: 'nope' }, 1000, 'application/pdf'],
    ['UNIVERSITY_REQUIRED', { university_id: null }, 1000, 'application/pdf'],
    ['PERMISSION_REQUIRED', { permission_confirmed: false }, 1000, 'application/pdf'],
    ['FILE_SIZE', {}, 20000001, 'application/pdf'],
    ['FILE_SIZE', {}, 0, 'application/pdf'],
    ['FILE_TYPE', {}, 1000, 'text/html'],
  ])('refuses with %s: %j', async (code, changes, size, type) => {
    await expect(begin(teacher, changes, size, type)).rejects.toThrow(code);
  });

  it('cannot be finished by someone else, late, or with a different size', async () => {
    const { upload_id } = await begin(teacher);
    await expect(service('service_finish_upload', admin, upload_id, 1000, 'e')).rejects.toThrow(
      'UPLOAD_UNKNOWN',
    );
    await expect(service('service_finish_upload', teacher, upload_id, 999, 'e')).rejects.toThrow(
      'FILE_SIZE',
    );
    await db.query(`update upload_intents set expires_at = now() - interval '1 second'`);
    await expect(service('service_finish_upload', teacher, upload_id, 1000, 'e')).rejects.toThrow(
      'UPLOAD_EXPIRED',
    );
  });

  it('has a daily limit', async () => {
    for (let count = 0; count < 20; count += 1) await begin(teacher);
    await expect(begin(teacher)).rejects.toThrow('RATE_LIMITED');
  });

  it('labels an admin upload as the team’s, and practice papers as team made', async () => {
    const id = await submit(admin, { material_type: 'model_paper' });
    expect(await material(id)).toMatchObject({
      uploader_display: 'Tech Bytes Design Team',
      provenance_status: 'team_created',
    });
  });

  it('accepts a title with no Latin letters', async () => {
    await submit(teacher, { title: 'اردو نوٹس' });
  });
});

describe('review', () => {
  it('publishes once, records who did it, and refuses a second decision', async () => {
    const id = await submit(teacher);
    await review(admin, id, 'approve');
    expect((await material(id)).status).toBe('published');
    await expect(review(admin, id, 'reject', 'other')).rejects.toThrow('ALREADY_REVIEWED');
    const { rows } = await queryAs(
      db,
      admin,
      `select admin_id, action from admin_audit_log where target_id = $1`,
      [id],
    );
    expect(rows).toEqual([{ admin_id: admin, action: 'material.approve' }]);
  });

  it('needs a reason to reject, and shows it to the uploader only', async () => {
    const id = await submit(teacher);
    await expect(review(admin, id, 'reject')).rejects.toThrow('REASON_REQUIRED');
    await review(admin, id, 'reject', 'unreadable');
    const mine = await queryAs(db, teacher, `select review_reason from my_submissions()`);
    expect(mine.rows).toEqual([{ review_reason: 'unreadable' }]);
    expect((await queryAs(db, student, `select * from my_submissions()`)).rows).toEqual([]);
  });

  it('is closed to everyone but admins', async () => {
    const id = await submit(teacher);
    for (const user of [teacher, student]) {
      await expect(review(user, id, 'approve')).rejects.toThrow('NOT_ALLOWED');
      await expect(queryAs(db, user, `select * from review_queue()`)).rejects.toThrow(
        'NOT_ALLOWED',
      );
      expect((await queryAs(db, user, `select * from admin_audit_log`)).rows).toEqual([]);
      await expect(service('service_admin_file', user, id)).rejects.toThrow('NOT_ALLOWED');
    }
  });
});

describe('downloading', () => {
  const intent = () => crypto.randomUUID();

  it('is refused unless published, and stops when hidden', async () => {
    const id = await submit(teacher);
    const prepare = () => service('service_prepare_download', student, id, intent());
    await expect(prepare()).rejects.toThrow('MATERIAL_UNAVAILABLE');
    await review(admin, id, 'approve');
    await prepare();
    await review(admin, id, 'hide', 'other');
    await expect(prepare()).rejects.toThrow('MATERIAL_UNAVAILABLE');
  });

  it('is refused to a suspended account', async () => {
    const id = await submit(teacher);
    await review(admin, id, 'approve');
    await db.query(`update profiles set account_status = 'suspended' where id = $1`, [student]);
    await expect(service('service_prepare_download', student, id, intent())).rejects.toThrow(
      'NOT_ALLOWED',
    );
  });

  it('counts starts, not permissions, views or retries', async () => {
    const id = await submit(teacher);
    await review(admin, id, 'approve');
    const count = async () => Number((await material(id)).download_count);
    const first = intent();
    await service('service_prepare_download', student, id, first);
    await service('service_prepare_download', student, id, first);
    expect(await count()).toBe(0);
    await service('service_download_started', student, first);
    await service('service_download_started', student, first);
    expect(await count()).toBe(1);

    const again = intent();
    await service('service_prepare_download', student, id, again);
    await service('service_download_started', student, again);
    expect(await count()).toBe(1);

    await service('service_download_started', student, intent());
    const other = intent();
    await service('service_prepare_download', teacher, id, other);
    await service('service_download_started', student, other);
    expect(await count()).toBe(1);
    await service('service_download_started', teacher, other);
    expect(await count()).toBe(2);
  });
});

it('keeps the file service functions away from browsers', async () => {
  const { rows } = await db.query<{ name: string }>(
    `select p.oid::regprocedure::text as name from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.proname like 'service%'
     and (has_function_privilege('anon', p.oid, 'execute')
       or has_function_privilege('authenticated', p.oid, 'execute'))`,
  );
  expect(rows).toEqual([]);
  for (const table of ['upload_intents', 'material_download_events', 'platform_settings']) {
    await expect(queryAs(db, admin, `select * from ${table}`)).rejects.toThrow(/permission denied/);
  }
});
