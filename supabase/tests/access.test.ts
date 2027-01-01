import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, queryAs, seedSql } from './database';

let db: PGlite;
const ids: Record<string, string> = {};

async function signUp(name: string, meta: object = {}) {
  const { rows } = await db.query<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`,
    [`${name}@example.test`, JSON.stringify({ display_name: name, ...meta })],
  );
  ids[name] = rows[0]!.id;
}
const id = (name: string) => ids[name]!;

beforeAll(async () => {
  db = await createDatabase();
  await db.exec(seedSql());
  for (const name of ['asha', 'bilal', 'teacher', 'admin', 'suspended', 'open']) await signUp(name);
  await signUp('forger', { account_type: 'admin', role: 'admin', is_verified: true });
  await db.query(`update profiles set account_type = 'student' where id = any($1)`, [
    [id('asha'), id('bilal'), id('suspended'), id('open')],
  ]);
  await db.query(`update profiles set account_type = 'admin' where id = $1`, [id('admin')]);
  await db.query(`update profiles set account_type = 'teacher' where id = $1`, [id('teacher')]);
  await db.query(`update profiles set is_public = true where id = any($1)`, [
    [id('open'), id('suspended')],
  ]);
  await db.query(`update profiles set account_status = 'suspended' where id = $1`, [
    id('suspended'),
  ]);
  await db.query(`insert into teacher_profiles (user_id) values ($1)`, [id('teacher')]);
  await db.query(
    `insert into student_academic_profiles (user_id, semester) values ($1, 1), ($2, 3)`,
    [id('asha'), id('bilal')],
  );
}, 60_000);

describe('signup', () => {
  it('ignores roles sent by the browser', async () => {
    const { rows } = await db.query(
      `select account_type, is_verified from profiles where id = $1`,
      [id('forger')],
    );
    expect(rows).toEqual([{ account_type: null, is_verified: false }]);
  });
});

describe('protected profile fields', () => {
  it.each([
    `account_type = 'admin'`,
    `account_status = 'active'`,
    `is_verified = true`,
    `avatar_object_key = 'x'`,
    `id = gen_random_uuid()`,
  ])('a user cannot set %s', async (change) => {
    await expect(
      queryAs(db, id('asha'), `update profiles set ${change} where id = $1`, [id('asha')]),
    ).rejects.toThrow(/permission denied/);
  });

  it('a user can edit their own name but nobody else’s', async () => {
    const own = await queryAs(
      db,
      id('asha'),
      `update profiles set display_name = 'Asha K' where id = $1`,
      [id('asha')],
    );
    expect(own.affectedRows).toBe(1);
    const other = await queryAs(
      db,
      id('asha'),
      `update profiles set display_name = 'x' where id = $1`,
      [id('open')],
    );
    expect(other.affectedRows).toBe(0);
  });

  it('a suspended user cannot edit their profile', async () => {
    const result = await queryAs(db, id('suspended'), `update profiles set bio = 'x'`);
    expect(result.affectedRows).toBe(0);
  });

  it.each([
    `insert into user_capabilities (user_id, capability) values (auth.uid(), 'upload')`,
    `insert into teacher_profiles (user_id, activation_status) values (auth.uid(), 'active')`,
    `update teacher_profiles set activation_status = 'active'`,
    `update student_academic_profiles set semester = 2`,
    `insert into profiles (id, display_name) values (gen_random_uuid(), 'x')`,
    `delete from profiles`,
  ])('direct write is refused: %s', async (sql) => {
    await expect(queryAs(db, id('teacher'), sql)).rejects.toThrow(/permission denied/);
  });
});

describe('private records', () => {
  it('nobody but the owner and admins can read a profile row, not even a public one', async () => {
    await expect(queryAs(db, null, `select display_name from profiles`)).rejects.toThrow(
      /permission denied/,
    );
    const { rows } = await queryAs(db, id('asha'), `select id from profiles`);
    expect(rows).toEqual([{ id: id('asha') }]);
  });

  it('a visitor cannot read account status or academic details', async () => {
    await expect(queryAs(db, null, `select account_status from profiles`)).rejects.toThrow(
      /permission denied/,
    );
    await expect(queryAs(db, null, `select * from student_academic_profiles`)).rejects.toThrow(
      /permission denied/,
    );
  });

  it('a user sees only their own academic profile, an admin sees all', async () => {
    const own = await queryAs(db, id('asha'), `select user_id from student_academic_profiles`);
    expect(own.rows).toEqual([{ user_id: id('asha') }]);
    const all = await queryAs(db, id('admin'), `select user_id from student_academic_profiles`);
    expect(all.rows).toHaveLength(2);
  });

  it('no browser role can read auth.users', async () => {
    await expect(queryAs(db, id('admin'), `select * from auth.users`)).rejects.toThrow(
      /permission denied/,
    );
  });
});

describe('upload permission', () => {
  const canUpload = async (name: string) =>
    (
      await queryAs<{ can_upload: boolean }>(
        db,
        id(name),
        `select (my_account() ->> 'can_upload')::boolean can_upload`,
      )
    ).rows[0]?.can_upload;

  it('follows teacher activation, and stops as soon as it is withdrawn', async () => {
    expect(await canUpload('teacher')).toBe(false);
    await db.query(`update teacher_profiles set activation_status = 'active'`);
    expect(await canUpload('teacher')).toBe(true);
    await db.query(`update teacher_profiles set activation_status = 'suspended'`);
    expect(await canUpload('teacher')).toBe(false);
  });

  it('follows a student grant, and stops when it is revoked', async () => {
    expect(await canUpload('bilal')).toBe(false);
    await db.query(`insert into user_capabilities (user_id, capability) values ($1, 'upload')`, [
      id('bilal'),
    ]);
    expect(await canUpload('bilal')).toBe(true);
    await db.query(`update user_capabilities set revoked_at = now()`);
    expect(await canUpload('bilal')).toBe(false);
  });

  it('cannot be probed for another user', async () => {
    await expect(
      queryAs(db, id('asha'), `select private.user_can_upload($1)`, [id('bilal')]),
    ).rejects.toThrow(/permission denied/);
  });
});

describe('every table', () => {
  it('has row level security on', async () => {
    const { rows } = await db.query(
      `select relname from pg_class where relnamespace = 'public'::regnamespace
       and relkind = 'r' and not relrowsecurity`,
    );
    expect(rows).toEqual([]);
  });

  it('gives visitors no write access', async () => {
    const { rows } = await db.query(
      `select table_name, privilege_type from information_schema.role_table_grants
       where grantee = 'anon' and table_schema = 'public' and privilege_type <> 'SELECT'`,
    );
    expect(rows).toEqual([]);
  });

  it('gives signed-in users no table-wide write access', async () => {
    const { rows } = await db.query(
      `select table_name, privilege_type from information_schema.role_table_grants
       where grantee = 'authenticated' and table_schema = 'public' and privilege_type <> 'SELECT'`,
    );
    expect(rows).toEqual([]);
  });
});
