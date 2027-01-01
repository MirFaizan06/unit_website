import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, demoSql, queryAs, seedSql } from './database';

let db: PGlite;
let admin: string;
let teacher: string;
let student: string;
let subject: string;

async function person(type: string, email = `${crypto.randomUUID()}@example.test`) {
  const { rows } = await db.query<{ id: string }>(
    `insert into auth.users (email) values ($1) returning id`,
    [email],
  );
  const id = rows[0]!.id;
  await db.query(`update profiles set account_type = $2, display_name = $2 where id = $1`, [
    id,
    type,
  ]);
  return id;
}
async function call<T = unknown>(user: string | null, fn: string, ...args: unknown[]) {
  const list = args.map((_, index) => `$${index + 1}`).join(', ');
  const { rows } = await queryAs<T>(db, user, `select * from ${fn}(${list})`, args);
  return rows;
}
const change = (what: string, user: string, reason: string | null = 'because') =>
  call(admin, 'admin_change_user', user, what, reason);
const canUpload = async (user: string) =>
  (await db.query<{ r: boolean }>(`select private.user_can_upload($1) r`, [user])).rows[0]!.r;
const value = async <T>(sql: string, ...params: unknown[]) =>
  (await db.query<{ v: T }>(sql, params)).rows[0]?.v;
const lastAudit = async () =>
  (
    await call<{ action: string; metadata: Record<string, unknown>; admin: string }>(
      admin,
      'admin_audit',
    )
  )[0]!;
const published = async (offset = 0) =>
  (await value<string>(
    `select id v from materials where status = 'published' order by slug offset $1 limit 1`,
    offset,
  ))!;

beforeAll(async () => {
  db = await createDatabase();
  await db.exec(seedSql());
  await db.exec(demoSql());
  subject = (await value<string>(`select id v from subjects order by name limit 1`))!;
}, 60_000);
beforeEach(async () => {
  admin = await person('admin');
  teacher = await person('teacher');
  student = await person('student');
  await db.query(`insert into teacher_profiles (user_id) values ($1)`, [teacher]);
});

it('closes every admin function to everyone else', async () => {
  const { rows } = await db.query<{ name: string; args: number }>(
    `select proname as name, pronargs::int as args from pg_proc
     where pronamespace = 'public'::regnamespace
       and (proname like 'admin\\_%' or proname in ('review_material', 'review_queue'))`,
  );
  expect(rows.length).toBeGreaterThan(12);
  const suspended = await person('admin');
  await db.query(`update profiles set account_status = 'suspended' where id = $1`, [suspended]);
  for (const { name, args } of rows) {
    const nulls = Array.from({ length: args }, () => null);
    for (const user of [student, teacher, suspended]) {
      await expect(call(user, name, ...nulls), name).rejects.toThrow('NOT_ALLOWED');
    }
    await expect(call(null, name, ...nulls), name).rejects.toThrow(/permission denied/);
  }
});

it('gives browsers no direct way into the new tables or the audit log', async () => {
  for (const table of [
    'user_status_history',
    'contributor_applications',
    'contributor_application_subjects',
    'material_reports',
  ]) {
    await expect(queryAs(db, admin, `select * from ${table}`), table).rejects.toThrow(
      /permission denied/,
    );
  }
  for (const sql of ['delete from admin_audit_log', `update admin_audit_log set action = 'x'`]) {
    await expect(queryAs(db, admin, sql)).rejects.toThrow(/permission denied/);
  }
});

describe('people', () => {
  it('activates a teacher, and takes uploading away again', async () => {
    expect(await canUpload(teacher)).toBe(false);
    await change('activate', teacher, null);
    expect(await canUpload(teacher)).toBe(true);
    await expect(change('deactivate', teacher, ' ')).rejects.toThrow('REASON_REQUIRED');
    await change('deactivate', teacher);
    expect(await canUpload(teacher)).toBe(false);
    expect(await lastAudit()).toMatchObject({
      action: 'user.deactivate',
      admin: 'admin',
      metadata: { reason: 'because' },
    });
  });

  it('suspends with a reason the person can read, and keeps the history', async () => {
    await change('activate', teacher, null);
    await change('suspend', teacher, 'Uploaded private papers');
    expect(await canUpload(teacher)).toBe(false);
    const own = await queryAs(db, teacher, `select status_reason from profiles where id = $1`, [
      teacher,
    ]);
    expect(own.rows).toEqual([{ status_reason: 'Uploaded private papers' }]);
    await change('unsuspend', teacher, null);
    expect(await canUpload(teacher)).toBe(true);
    const [row] = await call<{ admin_user: { history: unknown[]; status_reason: null } }>(
      admin,
      'admin_user',
      teacher,
    );
    expect(row?.admin_user.history).toHaveLength(2);
    expect(row?.admin_user.status_reason).toBeNull();
  });

  it('refuses changes that make no sense, and changes to yourself', async () => {
    await expect(change('suspend', admin)).rejects.toThrow('NOT_YOURSELF');
    for (const [what, user] of [
      ['activate', student],
      ['grant_upload', teacher],
      ['unsuspend', teacher],
      ['verify', student],
      ['make_admin', student],
    ] as const) {
      await expect(change(what, user), what).rejects.toThrow('CHANGE_NOT_POSSIBLE');
    }
  });

  it('masks emails, and finds one only when typed in full', async () => {
    const email = `hidden-${crypto.randomUUID()}@example.test`;
    const id = await person('student', email);
    const find = (query: string) =>
      call<{ id: string; email: string }>(admin, 'admin_users', query);
    expect(await find(email.toUpperCase())).toMatchObject([{ id, email: 'h•••@example.test' }]);
    expect(await find(email.slice(0, 20))).toEqual([]);
  });
});

describe('contributor applications', () => {
  const reason = 'I keep tidy notes for every unit of botany.';
  const apply = (user: string, text = reason, subjects = [subject]) =>
    call(user, 'apply_to_contribute', text, subjects, null);

  it('approves one student once', async () => {
    await apply(student);
    await expect(apply(student)).rejects.toThrow('ALREADY_APPLIED');
    const waiting = await call<{ id: string; student_id: string }>(admin, 'admin_applications');
    const mine = waiting.find((row) => row.student_id === student)!;
    await call(admin, 'admin_review_application', mine.id, true, null);
    expect(await canUpload(student)).toBe(true);
    await expect(
      call(admin, 'admin_review_application', mine.id, false, 'changed my mind'),
    ).rejects.toThrow('ALREADY_REVIEWED');
    await expect(apply(student)).rejects.toThrow('NOT_ALLOWED');
  });

  it('explains a refusal and makes the student wait before asking again', async () => {
    await apply(student);
    const id = await value(
      `select id v from contributor_applications where student_id = $1`,
      student,
    );
    await expect(call(admin, 'admin_review_application', id, false, null)).rejects.toThrow(
      'REASON_REQUIRED',
    );
    await call(admin, 'admin_review_application', id, false, 'Please add a sample');
    expect(await canUpload(student)).toBe(false);
    const [row] = await call<{ my_application: object }>(student, 'my_application');
    expect(row?.my_application).toMatchObject({
      status: 'rejected',
      review_note: 'Please add a sample',
      can_apply_again: false,
    });
    await expect(apply(student)).rejects.toThrow('ALREADY_APPLIED');
    await db.query(`update contributor_applications set reviewed_at = now() - interval '8 days'`);
    await apply(student);
  });

  it('is for students, with a real reason and subject', async () => {
    await expect(apply(teacher)).rejects.toThrow('NOT_ALLOWED');
    await expect(apply(student, 'please')).rejects.toThrow('DETAILS_INVALID');
    await expect(apply(student, reason, [])).rejects.toThrow('DETAILS_INVALID');
    await expect(apply(student, reason, [student])).rejects.toThrow('SUBJECT_INVALID');
  });
});

describe('reports', () => {
  const report = (user: string, material: string, reason = 'duplicate') =>
    call(user, 'report_material', material, reason, null);
  const openIds = async (material: string) =>
    (await call<{ id: string; material_id: string }>(admin, 'admin_reports'))
      .filter((row) => row.material_id === material)
      .map((row) => row.id);

  it('hides the material and closes every open report on it', async () => {
    const material = await published();
    await report(student, material);
    await report(student, material);
    await report(teacher, material, 'misleading');
    const ids = await openIds(material);
    expect(ids).toHaveLength(2);
    await call(admin, 'admin_resolve_report', ids[0], true, 'Seen');
    expect(await openIds(material)).toEqual([]);
    expect(await value(`select status v from materials where id = $1`, material)).toBe('hidden');
    await call(admin, 'review_material', material, 'restore', null, null);
  });

  it('can be dismissed, leaving the material alone', async () => {
    const material = await published(1);
    await report(student, material);
    const [id] = await openIds(material);
    await call(admin, 'admin_resolve_report', id, false, null);
    expect(await value(`select status v from materials where id = $1`, material)).toBe('published');
    await expect(call(admin, 'admin_resolve_report', id, true, null)).rejects.toThrow(
      'ALREADY_REVIEWED',
    );
  });

  it('refuses unknown reasons, hidden material and floods', async () => {
    const material = await published(2);
    await expect(report(student, material, 'boring')).rejects.toThrow('DETAILS_INVALID');
    const hidden = await value<string>(
      `select id v from materials where status = 'hidden' limit 1`,
    );
    await expect(report(student, hidden!)).rejects.toThrow('MATERIAL_UNAVAILABLE');
    for (let index = 3; index < 13; index += 1) await report(student, await published(index));
    await expect(report(student, material)).rejects.toThrow('RATE_LIMITED');
  });
});

describe('material corrections', () => {
  const changes = async (id: string, extra: object = {}) =>
    JSON.stringify({
      ...(await value<object>(`select to_jsonb(m) v from materials m where id = $1`, id)),
      ...extra,
    });

  it('records what changed, from and to', async () => {
    const id = await published();
    const before = await value<string>(`select title v from materials where id = $1`, id);
    await call(admin, 'admin_update_material', id, await changes(id, { title: 'Corrected title' }));
    expect(await lastAudit()).toMatchObject({
      action: 'material.edit',
      metadata: { changes: { title: { from: before, to: 'Corrected title' } } },
    });
    const count = () => value(`select count(*) v from admin_audit_log`);
    const total = await count();
    await call(admin, 'admin_update_material', id, await changes(id));
    expect(await count()).toEqual(total);
  });

  it('refuses values that do not fit', async () => {
    const id = await published();
    for (const bad of [{ title: 'x' }, { semester: 11 }, { semester: null }, { exam_year: 'soon' }])
      await expect(
        call(admin, 'admin_update_material', id, await changes(id, bad)),
      ).rejects.toThrow('DETAILS_INVALID');
    await expect(
      call(admin, 'admin_update_material', id, await changes(id, { subject_id: admin })),
    ).rejects.toThrow('SUBJECT_INVALID');
  });

  it('removes and restores without deleting', async () => {
    const id = await published();
    await call(admin, 'review_material', id, 'remove', 'no_permission', null);
    expect(await value(`select status v from materials where id = $1`, id)).toBe('removed');
    await call(admin, 'review_material', id, 'restore', null, null);
    expect(await value(`select status v from materials where id = $1`, id)).toBe('published');
  });
});

describe('lists', () => {
  const save = async (kind: string, id: string | null, name: string, active = true) =>
    (
      await call<{ admin_save_entry: string }>(
        admin,
        'admin_save_entry',
        kind,
        id,
        name,
        active,
        null,
      )
    )[0]!.admin_save_entry;

  it('adds entries with their own address, and refuses a second of the same name', async () => {
    const id = await save('college', null, 'Test  College');
    expect(await value(`select name || '|' || slug v from colleges where id = $1`, id)).toBe(
      'Test College|test-college',
    );
    await expect(save('college', null, 'test college')).rejects.toThrow('NAME_TAKEN');
    await save('college', null, 'Test College!');
    expect(await value(`select slug v from colleges where name = 'Test College!'`)).toBe(
      'test-college-2',
    );
    await expect(save('stream', null, 'Nope')).rejects.toThrow('DETAILS_INVALID');
  });

  it('retires a subject without touching its material, and search follows a rename', async () => {
    const id = (await value<string>(
      `select subject_id v from materials where status = 'published' limit 1`,
    ))!;
    const count = () => value(`select count(*) v from materials where subject_id = $1`, id);
    const before = await count();
    await save('subject', id, 'Renamed Subject', false);
    expect(await count()).toEqual(before);
    const visible = await queryAs(db, student, `select 1 from subjects where id = $1`, [id]);
    expect(visible.rows).toEqual([]);
    const found = await queryAs(
      db,
      null,
      `select 1 from search_materials(p_query => 'renamed subject')`,
    );
    expect(found.rows.length).toBeGreaterThan(0);
  });

  it('links a college only with a source, and can end the link', async () => {
    const college = await save('college', null, 'Linkable College');
    const university = await value<string>(`select id v from universities limit 1`);
    const link = (on: boolean, source: string | null) =>
      call(admin, 'admin_set_link', college, university, on, source);
    const state = async () =>
      (await call<{ id: string; link: string }>(null, 'colleges_for_university', university)).find(
        (row) => row.id === college,
      )?.link;
    await expect(link(true, null)).rejects.toThrow('SOURCE_REQUIRED');
    await link(true, 'University website');
    expect(await state()).toBe('linked');
    await link(false, null);
    expect(await state()).toBe('other');
    await expect(link(false, null)).rejects.toThrow('CHANGE_NOT_POSSIBLE');
    await link(true, 'Checked again');
    expect(await state()).toBe('linked');
  });
});
