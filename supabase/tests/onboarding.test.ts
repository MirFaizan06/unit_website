import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, queryAs, seedSql } from './database';

let db: PGlite;
let user: string;
let university: string;
let college: string;
let subjects: string[];

beforeAll(async () => {
  db = await createDatabase();
  await db.exec(seedSql());
  const one = async (sql: string) => (await db.query<{ id: string }>(sql)).rows.map((r) => r.id);
  university = (await one(`select id from universities where source_id = 'univ-kashmir'`))[0]!;
  college = (await one(`select id from colleges order by name limit 1`))[0]!;
  subjects = await one(`select id from subjects order by name limit 5`);
}, 60_000);

beforeEach(async () => {
  const { rows } = await db.query<{ id: string }>(
    `insert into auth.users default values returning id`,
  );
  user = rows[0]!.id;
});

type Student = Partial<{
  university: string | null;
  semester: number | null;
  college: string | null;
  typed: string | null;
  programme: string | null;
  slots: Record<string, string | null>;
  terms: boolean;
  major: string | null;
}>;
const saveStudent = (input: Student = {}) =>
  queryAs(
    db,
    user,
    `select save_student_profile(p_university_id => $1, p_semester => $2, p_college_id => $3,
      p_college_other => $4, p_programme_id => $5, p_slots => $6, p_accept_terms => $7,
      p_major_subject_id => $8)`,
    [
      input.university === undefined ? university : input.university,
      input.semester === undefined ? 1 : input.semester,
      input.college ?? null,
      input.typed ?? null,
      input.programme ?? null,
      JSON.stringify(input.slots ?? {}),
      input.terms ?? true,
      input.major ?? null,
    ],
  );
const saveTeacher = (places: unknown, terms = true) =>
  queryAs(db, user, `select save_teacher_profile(p_places => $1, p_accept_terms => $2)`, [
    JSON.stringify(places),
    terms,
  ]);
type Account = {
  account_type: string | null;
  onboarded: boolean | null;
  can_upload: boolean;
  is_verified: boolean;
  student: { college_name: string | null; semester: number; slots: object } | null;
  teacher: { activation_status: string; verification_status: string; places: object[] } | null;
};
const account = async () =>
  (await queryAs<{ a: Account }>(db, user, `select my_account() a`)).rows[0]!.a;

describe('student onboarding', () => {
  it('saves a listed college and the subjects for the semester', async () => {
    await saveStudent({ college, semester: 1, slots: { VAC1: subjects[0]!, MINOR: subjects[1]! } });
    const saved = await account();
    expect(saved).toMatchObject({ account_type: 'student', onboarded: true, can_upload: false });
    expect(saved.student?.slots).toEqual({ VAC1: subjects[0], MINOR: subjects[1] });
  });

  it('saves a typed college, trimmed', async () => {
    await saveStudent({ typed: '  My unlisted college ' });
    expect((await account()).student?.college_name).toBe('My unlisted college');
  });

  it('accepts a student at the university itself', async () => {
    await saveStudent();
    expect((await account()).student?.college_name).toBeNull();
  });

  it.each<[string, () => Student]>([
    ['UNIVERSITY_REQUIRED', () => ({ university: null })],
    ['UNIVERSITY_REQUIRED', () => ({ university: college })],
    ['SEMESTER_REQUIRED', () => ({ semester: null })],
    ['SEMESTER_REQUIRED', () => ({ semester: 11 })],
    ['COLLEGE_INVALID', () => ({ college: university })],
    ['COLLEGE_INVALID', () => ({ college, typed: 'Both' })],
    ['COLLEGE_INVALID', () => ({ typed: 'x' })],
    ['PROGRAMME_INVALID', () => ({ programme: college })],
    ['SLOT_NOT_ALLOWED', () => ({ semester: 3, slots: { VAC1: subjects[0]! } })],
    ['SLOT_NOT_ALLOWED', () => ({ semester: 4, slots: { SKILL: subjects[0]! } })],
    ['SLOT_NOT_ALLOWED', () => ({ semester: 1, slots: { MAJOR_CT1: subjects[0]! } })],
    ['SLOT_NOT_ALLOWED', () => ({ semester: 5, slots: { MAJOR_CT1: subjects[0]! } })],
    ['SUBJECT_INVALID', () => ({ slots: { MINOR: college } })],
    ['TERMS_REQUIRED', () => ({ terms: false })],
  ])('refuses with %s and saves nothing', async (code, input) => {
    await expect(saveStudent(input())).rejects.toThrow(code);
    expect((await account()).account_type).toBeNull();
  });

  it('clears the old subjects when the semester changes', async () => {
    await saveStudent({ semester: 2, slots: { VAC1: subjects[0]! } });
    await saveStudent({ semester: 4, slots: { MINOR: subjects[1]! } });
    expect((await account()).student).toMatchObject({
      semester: 4,
      slots: { MINOR: subjects[1] },
    });
  });

  it('keeps a history when the college changes, not when only the semester does', async () => {
    await saveStudent({ college, semester: 1 });
    await saveStudent({ college, semester: 2 });
    await saveStudent({ typed: 'Another college', semester: 2 });
    const { rows } = await queryAs(db, user, `select previous from academic_affiliation_history`);
    expect(rows).toHaveLength(1);
  });

  it('takes the major from the stream, or checks the one that was chosen', async () => {
    const id = async (table: string, source: string) =>
      (await db.query<{ id: string }>(`select id from ${table} where source_id = $1`, [source]))
        .rows[0]!.id;
    const [bca, bsc] = [await id('programmes', 'degree-bca'), await id('programmes', 'degree-bsc')];
    const [physics, urdu] = [
      await id('subjects', 'subj-physics'),
      await id('subjects', 'subj-urdu'),
    ];
    const major = async () => (await account()).student as unknown as Record<string, unknown>;
    await saveStudent({ programme: bca, major: physics, semester: 5 });
    expect(await major()).toMatchObject({
      programme_name: 'BCA',
      major_name: 'Computer Applications',
    });
    await saveStudent({ programme: bsc, major: physics });
    expect(await major()).toMatchObject({ major_name: 'Physics' });
    await expect(saveStudent({ programme: bsc, major: urdu })).rejects.toThrow('SUBJECT_INVALID');
    await saveStudent({ major: urdu });
    expect(await major()).toMatchObject({ programme_name: null, major_name: 'Urdu' });
  });

  it('offers every general degree, with one major where the stream decides it', async () => {
    const { rows } = await db.query<{ name: string; majors: string[] }>(
      `select p.name, array(select m.name from majors_for_programme(p.id) m) as majors
       from programmes p where p.source_id like 'degree-%' order by p.name collate "C"`,
    );
    const majors = Object.fromEntries(rows.map((row) => [row.name, row.majors]));
    expect(Object.keys(majors)).toEqual(
      'BA BBA BCA BCom BSc BTech MA MBA MCA MCom MSc MTech'.split(' '),
    );
    expect([majors.BCom, majors.MCom]).toEqual([['Commerce'], ['Commerce']]);
    expect([majors.BBA, majors.MBA]).toEqual([
      ['Business Administration'],
      ['Business Administration'],
    ]);
    expect(majors.MCA).toEqual(['Computer Applications']);
    expect(majors.BTech).toContain('Civil Engineering');
    expect(majors.BTech).not.toContain('Botany');
    expect(majors.MSc).toEqual(majors.BSc);
  });

  it('has no minor or VAC in a master’s course', async () => {
    const { rows } = await db.query<{ id: string }>(
      `select id from programmes where source_id = 'degree-mca'`,
    );
    const programme = rows[0]!.id;
    await expect(
      saveStudent({ programme, semester: 1, slots: { MINOR: subjects[0]! } }),
    ).rejects.toThrow('SLOT_NOT_ALLOWED');
    await saveStudent({ programme, semester: 1 });
  });

  it('requires a slot, and one of its options, once the programme has them', async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into programmes (name) values ('Test programme') returning id`,
    );
    const programme = rows[0]!.id;
    await db.query(
      `insert into programme_subject_options (programme_id, semester, slot_code, subject_id)
       values ($1, 1, 'AEC', $2)`,
      [programme, subjects[0]],
    );
    await expect(saveStudent({ programme })).rejects.toThrow('SLOT_REQUIRED');
    await expect(saveStudent({ programme, slots: { AEC: subjects[1]! } })).rejects.toThrow(
      'SUBJECT_INVALID',
    );
    await saveStudent({ programme, slots: { AEC: subjects[0]! } });
  });
});

describe('teacher onboarding', () => {
  const place = () => ({
    university_id: university,
    college_id: college,
    subject_ids: subjects.slice(0, 2),
  });

  it('starts pending, with no upload permission', async () => {
    await saveTeacher([place(), { ...place(), college_id: null, college_other: 'Unlisted' }]);
    const saved = await account();
    expect(saved).toMatchObject({ account_type: 'teacher', onboarded: true, can_upload: false });
    expect(saved.teacher).toMatchObject({ activation_status: 'pending_activation' });
    expect(saved.teacher?.places).toHaveLength(2);
  });

  it.each<[string, () => unknown]>([
    ['PLACE_REQUIRED', () => []],
    ['PLACE_REQUIRED', () => ({})],
    ['SUBJECT_REQUIRED', () => [{ ...place(), subject_ids: [] }]],
    ['SUBJECT_INVALID', () => [{ ...place(), subject_ids: [college] }]],
    ['UNIVERSITY_REQUIRED', () => [{ ...place(), university_id: null }]],
  ])('refuses with %s', async (code, places) => {
    await expect(saveTeacher(places())).rejects.toThrow(code);
  });

  it('removes the tick when a verified teacher changes college, not when nothing changed', async () => {
    await saveTeacher([place()]);
    await db.query(
      `update teacher_profiles set activation_status = 'active', verification_status = 'verified' where user_id = $1`,
      [user],
    );
    await db.query(`update profiles set is_verified = true where id = $1`, [user]);
    await saveTeacher([place()]);
    expect((await account()).is_verified).toBe(true);
    await saveTeacher([{ ...place(), college_id: null, college_other: 'Moved' }]);
    const saved = await account();
    expect(saved.is_verified).toBe(false);
    expect(saved.teacher).toMatchObject({
      activation_status: 'active',
      verification_status: 'pending',
    });
  });
});

describe('account type', () => {
  it('cannot be changed after it is chosen', async () => {
    await saveStudent();
    await expect(
      saveTeacher([{ university_id: university, college_id: college, subject_ids: subjects }]),
    ).rejects.toThrow('ACCOUNT_TYPE_FIXED');
  });

  it('cannot be claimed directly, and admin is refused inside the function too', async () => {
    await expect(
      queryAs(db, user, `select private.claim_account_type('admin', true)`),
    ).rejects.toThrow(/permission denied/);
    await expect(db.query(`select private.claim_account_type('admin', true)`)).rejects.toThrow();
  });

  it('is closed to visitors and suspended users', async () => {
    await expect(queryAs(db, null, `select my_account()`)).rejects.toThrow(/permission denied/);
    await db.query(`update profiles set account_status = 'suspended' where id = $1`, [user]);
    await expect(saveStudent()).rejects.toThrow('NOT_ALLOWED');
  });
});
