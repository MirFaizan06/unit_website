import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, queryAs, seedSql } from './database';

type Listed = { name: string; slug: string; member: boolean };
type Home = { shown: boolean; universities: Listed[]; colleges: Listed[] };

let db: PGlite;
let admin: string;
let account: string;
let university: string;
let college: string;
let collegeName: string;
let subject: string;
let used = 0;

const value = async <T>(sql: string, ...params: unknown[]) =>
  (await db.query<{ v: T }>(sql, params)).rows[0]!.v;
async function person(type: string | null, name = 'Asha') {
  const id = await value<string>(
    `insert into auth.users (email) values ($1) returning id v`,
    `${crypto.randomUUID()}@college.test`,
  );
  await db.query(`update profiles set account_type = $2, display_name = $3 where id = $1`, [
    id,
    type,
    name,
  ]);
  return id;
}
async function call<T = unknown>(user: string | null, fn: string, args: Record<string, unknown>) {
  const list = Object.keys(args).map((key, index) => `${key} => $${index + 1}`);
  const { rows } = await queryAs<{ r: T }>(
    db,
    user,
    `select ${fn}(${list.join(', ')}) r`,
    Object.values(args),
  );
  return rows[0]!.r;
}
const register = (user: string, changes: Record<string, unknown> = {}) =>
  call(user, 'save_institution_profile', {
    p_kind: 'college',
    p_university_id: university,
    p_college_id: college,
    p_contact_name: 'Asha',
    p_contact_role: 'Librarian',
    p_authorised: true,
    p_accept_terms: true,
    ...changes,
  });
const decide = (user: string, p_decision: string, more: Record<string, unknown> = {}) =>
  call(admin, 'admin_review_institution', { p_user: user, p_decision, ...more });
const home = (user: string | null = null) => call<Home>(user, 'home_institutions', {});
const mine = (user: string) =>
  call<{
    display_name: string;
    can_upload: boolean;
    onboarded: boolean;
    institution: {
      status: string;
      name: string;
      university_id: string;
      review_note: string | null;
    };
  }>(user, 'my_account', {});
const details = (changes: object = {}) => ({
  title: 'Paper of 2025',
  material_type: 'pyq',
  university_id: university,
  college_id: college,
  subject_id: subject,
  semester: 1,
  permission_confirmed: true,
  ...changes,
});
const begin = (user: string, changes: object = {}) =>
  value<{ upload_id: string }>(
    `select service_begin_upload($1, 'application/pdf', 1000, $2) v`,
    user,
    JSON.stringify(details(changes)),
  );

/** Something published, or in another state, for the college of this test. */
const publish = (changes: Record<string, unknown> = {}) => {
  const row: Record<string, unknown> = {
    slug: crypto.randomUUID(),
    title: 'Paper of 2025',
    material_type: 'pyq',
    university_id: university,
    college_id: college,
    subject_id: subject,
    semester: 1,
    uploader_display: 'Asha',
    object_key: crypto.randomUUID(),
    mime_type: 'application/pdf',
    file_size_bytes: 1000,
    status: 'published',
    published_at: new Date().toISOString(),
    ...changes,
  };
  const names = Object.keys(row);
  return value<string>(
    `insert into materials (${names.join(', ')})
     values (${names.map((_, index) => `$${index + 1}`).join(', ')}) returning id v`,
    ...Object.values(row),
  );
};

beforeAll(async () => {
  db = await createDatabase();
  await db.exec(seedSql());
  university = await value(`select id v from universities order by name limit 1`);
  subject = await value(`select id v from subjects order by name limit 1`);
  admin = await person('admin', 'Admin');
}, 60_000);
beforeEach(async () => {
  // A different college each time, because only one account can speak for it.
  const { rows } = await db.query<{ id: string; name: string }>(
    `select id, name from colleges c where (select count(*) from colleges x where x.name = c.name) = 1
     order by name offset ${used++} limit 1`,
  );
  college = rows[0]!.id;
  collegeName = rows[0]!.name;
  account = await person(null);
  await db.exec('delete from materials');
});

describe('the list on the home page', () => {
  const listed = async (name = collegeName) =>
    (await home()).colleges.some((item) => item.name === name);

  it('names only places that have published material right now', async () => {
    expect(await home()).toEqual({ shown: true, universities: [], colleges: [] });
    const material = await publish({ status: 'pending_review' });
    expect(await listed()).toBe(false);
    await db.query(`update materials set status = 'published' where id = $1`, [material]);
    const list = await home();
    expect(list.colleges).toHaveLength(1);
    expect(list.colleges[0]).toMatchObject({ name: collegeName, member: false });
    expect(list.universities).toHaveLength(1);
    expect(Object.keys(list.colleges[0]!).sort()).toEqual(['member', 'name', 'slug']);
    await db.query(`update materials set status = 'hidden' where id = $1`, [material]);
    expect((await home()).universities).toEqual([]);
  });

  it('shows two entries with one name once, and leads to the one with more', async () => {
    const twin = await value<string>(
      `insert into colleges (name, slug, status) values (upper($1), 'twin', 'active') returning id v`,
      collegeName,
    );
    await publish();
    await publish({ college_id: twin });
    await publish({ college_id: twin });
    const same = (await home()).colleges.filter(
      (item) => item.name.toLowerCase() === collegeName.toLowerCase(),
    );
    expect(same.map((item) => item.slug)).toEqual(['twin']);
  });

  it('follows what an admin chooses', async () => {
    await publish();
    expect(await listed()).toBe(true);
    const entries = async () =>
      (await call<{ entries: { id: string; materials: number }[] }>(admin, 'admin_home_list', {}))
        .entries;
    expect((await entries()).find((item) => item.id === college)?.materials).toBe(1);
    await call(admin, 'admin_set_on_home', {
      p_kind: 'college',
      p_ids: [college],
      p_shown: false,
    });
    expect(await listed()).toBe(false);
    await call(admin, 'admin_set_on_home', { p_kind: 'college', p_ids: [college], p_shown: true });
    expect(await listed()).toBe(true);
    await call(admin, 'admin_show_home_list', { p_shown: false });
    expect((await home()).shown).toBe(false);
    await call(admin, 'admin_show_home_list', { p_shown: true });
    expect((await home()).shown).toBe(true);
    await expect(
      call(admin, 'admin_set_on_home', { p_kind: 'subject', p_ids: [subject], p_shown: true }),
    ).rejects.toThrow('DETAILS_INVALID');
  });
});

describe('names', () => {
  const rename = (user: string, name: string) =>
    queryAs(db, user, `update profiles set display_name = $2 where id = $1`, [user, name]);
  const nameOf = (user: string) =>
    value<string>(`select display_name v from profiles where id = $1`, user);

  it('keeps the names of universities and colleges for the institutions', async () => {
    const student = await person('student');
    await expect(rename(student, `  ${collegeName.toUpperCase()} `)).rejects.toThrow(
      'NAME_RESERVED',
    );
    await rename(student, 'Asha K');
    expect(await nameOf(student)).toBe('Asha K');
    // Signing up must not fail because of it.
    const id = await value<string>(
      `insert into auth.users (email, raw_user_meta_data) values ('x@y.test', $1) returning id v`,
      JSON.stringify({ display_name: collegeName }),
    );
    expect(await nameOf(id)).toBe('New member');
  });

  it('can still turn down somebody who typed the college as their own name', async () => {
    await register(account, { p_contact_name: collegeName });
    await decide(account, 'reject', { p_note: 'Not you' });
    expect(await nameOf(account)).toBe('New member');
  });

  it('takes the tick from a student who changes their name, but not for other changes', async () => {
    const student = await person('student');
    const tick = () => value<boolean>(`select is_verified v from profiles where id = $1`, student);
    await db.query(`update profiles set is_verified = true where id = $1`, [student]);
    await queryAs(
      db,
      student,
      `update profiles set bio = 'Hello', display_name = display_name where id = $1`,
      [student],
    );
    expect(await tick()).toBe(true);
    await rename(student, 'Somebody Else');
    expect(await tick()).toBe(false);
  });
});

describe('registering', () => {
  it('waits for an admin, under the name of the person, and cannot upload', async () => {
    await register(account);
    expect(await mine(account)).toMatchObject({
      display_name: 'Asha',
      can_upload: false,
      onboarded: true,
      institution: { status: 'pending', name: collegeName },
    });
    await expect(begin(account)).rejects.toThrow('NOT_ALLOWED');
    // Nobody can find it, even after making the profile public.
    await queryAs(db, account, `update profiles set is_public = true where id = $1`, [account]);
    const student = await person('student');
    expect(await call(student, 'person_profile', { p_user: account })).toBeNull();
    await publish();
    expect((await home()).colleges.find((item) => item.name === collegeName)?.member).toBe(false);
  });

  it('keeps students and admins what they are', async () => {
    for (const type of ['student', 'admin']) {
      await expect(register(await person(type)), type).rejects.toThrow('ACCOUNT_TYPE_FIXED');
    }
    await register(account);
    await expect(
      call(account, 'save_student_profile', { p_university_id: university, p_semester: 1 }),
    ).rejects.toThrow('ACCOUNT_TYPE_FIXED');
    await expect(
      call(admin, 'admin_change_user', { p_user: account, p_change: 'grant_upload' }),
    ).rejects.toThrow('CHANGE_NOT_POSSIBLE');
    await expect(
      call(admin, 'admin_change_user', { p_user: account, p_change: 'verify' }),
    ).rejects.toThrow('CHANGE_NOT_POSSIBLE');
  });

  it('refuses incomplete details', async () => {
    for (const [changes, code] of [
      [{ p_accept_terms: false }, 'TERMS_REQUIRED'],
      [{ p_authorised: false }, 'TERMS_REQUIRED'],
      [{ p_college_id: null }, 'DETAILS_INVALID'],
      [{ p_university_id: null }, 'DETAILS_INVALID'],
      [{ p_college_other: 'Typed as well' }, 'DETAILS_INVALID'],
      [{ p_kind: 'university' }, 'DETAILS_INVALID'],
      [{ p_kind: 'school' }, 'DETAILS_INVALID'],
      [{ p_kind: null }, 'DETAILS_INVALID'],
      [{ p_contact_role: ' ' }, 'DETAILS_INVALID'],
      [{ p_contact_name: null }, 'DETAILS_INVALID'],
      [{ p_university_id: crypto.randomUUID() }, 'UNIVERSITY_REQUIRED'],
      [{ p_college_id: crypto.randomUUID() }, 'COLLEGE_INVALID'],
    ] as const) {
      await expect(register(account, changes), JSON.stringify(changes)).rejects.toThrow(code);
    }
    await expect(register(null as unknown as string)).rejects.toThrow(/permission denied/);
  });

  it('keeps registrations away from everyone but admins', async () => {
    await register(account);
    const student = await person('student');
    for (const user of [student, account]) {
      await expect(call(user, 'admin_institutions', {})).rejects.toThrow('NOT_ALLOWED');
      await expect(
        call(user, 'admin_review_institution', { p_user: account, p_decision: 'verify' }),
      ).rejects.toThrow('NOT_ALLOWED');
      await expect(queryAs(db, user, `select * from institution_profiles`)).rejects.toThrow(
        /permission denied/,
      );
    }
    const waiting = await call<{ id: string; email: string }[]>(admin, 'admin_institutions', {});
    expect(waiting.find((item) => item.id === account)?.email).toMatch(/@college\.test$/);
    const overview = await call<{ institutions_waiting: number }>(admin, 'admin_overview', {});
    expect(overview.institutions_waiting).toBe(waiting.length);
  });
});

describe('a verified institution', () => {
  beforeEach(async () => {
    await register(account);
    await decide(account, 'verify');
  });

  it('carries its own name, which it cannot change, and is marked as a member', async () => {
    await queryAs(db, account, `update profiles set display_name = 'Other' where id = $1`, [
      account,
    ]);
    expect(await mine(account)).toMatchObject({ display_name: collegeName, can_upload: true });
    await publish();
    expect((await home()).colleges.find((item) => item.name === collegeName)?.member).toBe(true);
    const student = await person('student');
    expect(await call(student, 'person_profile', { p_user: account })).toMatchObject({
      display_name: collegeName,
      account_type: 'institution',
      is_verified: true,
    });
    const told = await queryAs<{ type: string }>(
      db,
      account,
      `select type from my_notifications()`,
    );
    expect(told.rows).toEqual([{ type: 'institution_verified' }]);
  });

  it('uploads past papers and notes for itself only, still after a review', async () => {
    const other = await value<string>(`select id v from colleges where id <> $1 limit 1`, college);
    for (const changes of [{ college_id: other }, { college_id: null }]) {
      await expect(begin(account, changes)).rejects.toThrow('DETAILS_INVALID');
    }
    await expect(begin(account, { material_type: 'mock_test' })).rejects.toThrow(
      'TYPE_NOT_ALLOWED',
    );
    const { upload_id } = await begin(account);
    const { material_id } = await value<{ material_id: string }>(
      `select service_finish_upload($1, $2, 1000, 'etag') v`,
      account,
      upload_id,
    );
    const row = () =>
      db.query(`select status, uploader_display, provenance_status from materials where id = $1`, [
        material_id,
      ]);
    expect((await row()).rows).toEqual([
      {
        status: 'pending_review',
        uploader_display: collegeName,
        provenance_status: 'source_checked',
      },
    ]);
    await call(admin, 'review_material', { p_material: material_id, p_decision: 'approve' });
    const thanks = await call<{ people: { name: string; account_type: string }[] }>(
      null,
      'contributors',
      {},
    );
    expect(thanks.people).toContainEqual(
      expect.objectContaining({ name: collegeName, account_type: 'institution' }),
    );
    // A corrected name on the list reaches the account and its material.
    await call(admin, 'admin_save_entry', {
      p_kind: 'college',
      p_id: college,
      p_name: `${collegeName} New`,
      p_active: true,
    });
    expect((await mine(account)).display_name).toBe(`${collegeName} New`);
    expect((await row()).rows[0]).toMatchObject({ uploader_display: `${collegeName} New` });
  });

  it('is the only account for that institution', async () => {
    const second = await person(null);
    await expect(register(second)).rejects.toThrow('INSTITUTION_TAKEN');
  });

  it('can correct its contact, but not become another institution', async () => {
    const other = await value<string>(`select id v from colleges where id <> $1 limit 1`, college);
    await register(account, { p_college_id: other, p_contact_role: 'Principal' });
    const { rows } = await db.query(
      `select college_id, contact_role, status from institution_profiles where user_id = $1`,
      [account],
    );
    expect(rows).toEqual([{ college_id: college, contact_role: 'Principal', status: 'verified' }]);
  });

  it('loses the name, the mark and uploading when verification is withdrawn', async () => {
    await expect(decide(account, 'revoke')).rejects.toThrow('REASON_REQUIRED');
    await decide(account, 'revoke', { p_note: 'The college asked us to' });
    expect(await mine(account)).toMatchObject({
      display_name: 'Asha',
      can_upload: false,
      institution: { status: 'revoked', review_note: 'The college asked us to' },
    });
    await publish();
    expect((await home()).colleges.find((item) => item.name === collegeName)?.member).toBe(false);
    await expect(begin(account)).rejects.toThrow('NOT_ALLOWED');
  });

  it('is not shown as a member while suspended', async () => {
    await call(admin, 'admin_change_user', {
      p_user: account,
      p_change: 'suspend',
      p_reason: 'Spam',
    });
    await publish();
    expect((await home()).colleges.find((item) => item.name === collegeName)?.member).toBe(false);
  });
});

describe('deciding', () => {
  it('lets a refused institution correct its details and ask again', async () => {
    await register(account);
    await expect(decide(account, 'reject')).rejects.toThrow('REASON_REQUIRED');
    await decide(account, 'reject', { p_note: 'Use the college address' });
    expect((await mine(account)).institution).toMatchObject({
      status: 'rejected',
      review_note: 'Use the college address',
    });
    await expect(decide(account, 'verify')).rejects.toThrow('ALREADY_REVIEWED');
    await register(account);
    expect((await mine(account)).institution.status).toBe('pending');
    await expect(decide(account, 'nonsense')).rejects.toThrow('DETAILS_INVALID');
  });

  it('refuses the second of two who asked for the same institution', async () => {
    const second = await person(null);
    await register(account);
    await register(second);
    await decide(account, 'verify');
    await expect(decide(second, 'verify')).rejects.toThrow('INSTITUTION_TAKEN');
  });

  it('adds a typed college to the list, or matches it to one already there', async () => {
    const typed = { p_college_id: null, p_college_other: '  New   Valley College ' };
    await register(account, typed);
    await decide(account, 'verify');
    expect((await mine(account)).display_name).toBe('New Valley College');
    await publish();
    expect((await home()).colleges[0]).toBeDefined();
    const second = await person(null);
    await register(second, { ...typed, p_college_other: 'Valley Coll.' });
    await decide(second, 'verify', { p_college: college });
    expect((await mine(second)).display_name).toBe(collegeName);
  });

  it('takes the member mark away when a verified account deletes itself', async () => {
    await register(account);
    await decide(account, 'verify');
    await call(account, 'delete_my_account', {});
    expect(
      await value('select count(*)::int v from institution_profiles where user_id = $1', account),
    ).toBe(0);
    await publish();
    expect((await home()).colleges).toContainEqual(
      expect.objectContaining({ name: collegeName, member: false }),
    );
  });

  it('accepts a university that is not listed', async () => {
    await register(account, {
      p_kind: 'university',
      p_university_id: null,
      p_university_other: 'Far Away University',
      p_college_id: null,
    });
    await decide(account, 'verify');
    const place = await value<string>(
      `select university_id v from institution_profiles where user_id = $1`,
      account,
    );
    await publish({
      university_id: (await mine(account)).institution.university_id,
      college_id: null,
    });
    expect((await home()).universities).toContainEqual(
      expect.objectContaining({ name: 'Far Away University', member: true }),
    );
    await begin(account, { university_id: place, college_id: null });
  });
});
