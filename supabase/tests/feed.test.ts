import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, demoSql, queryAs, seedSql } from './database';

let db: PGlite;
let admin: string;
let teacher: string;
let student: string;
let target: Record<
  'id' | 'slug' | 'university_id' | 'college_id' | 'subject_id' | 'semester',
  string
>;
type FeedRow = {
  id: string;
  score: string;
  reasons: string[];
  as_of: string;
  slug: string;
  subject_name: string;
  material_type: string;
  semester: number;
};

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
async function call<T = unknown>(user: string | null, fn: string, ...args: unknown[]) {
  const list = args.map((_, index) => `$${index + 1}`).join(', ');
  const values = args.map((arg) => (arg && typeof arg === 'object' ? JSON.stringify(arg) : arg));
  return (await queryAs<T>(db, user, `select * from ${fn}(${list})`, values)).rows;
}
const feed = (user: string, ...args: unknown[]) => call<FeedRow>(user, 'my_feed', ...args);
const suspend = (user: string) =>
  db.query(`update profiles set account_status = 'suspended' where id = $1`, [user]);

beforeAll(async () => {
  db = await createDatabase();
  await db.exec(seedSql());
  await db.exec(demoSql());
  const { rows } = await db.query<typeof target>(
    `select * from materials where status = 'published' and college_id is not null
     order by slug limit 1`,
  );
  target = rows[0]!;
}, 60_000);

beforeEach(async () => {
  admin = await person('admin');
  teacher = await person('teacher');
  student = await person('student');
  await db.query(
    `insert into student_academic_profiles (user_id, university_id, college_id, semester,
      minor_subject_id) values ($1, $2, $3, $4, $5)`,
    [student, target.university_id, target.college_id, target.semester, target.subject_id],
  );
});

describe('feed', () => {
  it('puts the best match first and says why', async () => {
    const rows = await feed(student);
    expect(rows[0]!.reasons).toEqual(['subject', 'semester', 'college']);
    const scores = rows.map((row) => Number(row.score));
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    expect(rows.every((row) => row.reasons.includes('subject'))).toBe(true);
  });

  it('keeps out other subjects of the same college, unless no subject is known', async () => {
    const majors = (rows: FeedRow[]) => new Set(rows.map((row) => row.subject_name));
    await db.query(
      `update student_academic_profiles set minor_subject_id = null, major_subject_id = $2
       where user_id = $1`,
      [student, target.subject_id],
    );
    const own = await feed(student);
    expect(own[0]!.reasons).toEqual(['major', 'semester', 'college']);
    expect(majors(own).size).toBe(1);
    await db.query(
      `update student_academic_profiles set major_subject_id = null where user_id = $1`,
      [student],
    );
    expect(majors(await feed(student)).size).toBeGreaterThan(1);
  });

  it('can be narrowed, and can list everything by date', async () => {
    const latest = (type: string | null, semester: number | null = null) =>
      feed(student, null, null, null, 50, type, semester, null, true);
    const all = await latest(null);
    expect(all).toHaveLength(45);
    const papers = await latest('pyq');
    expect(papers.length).toBeGreaterThan(0);
    expect(papers.length).toBeLessThan(all.length);
    expect(papers.every((row) => row.material_type === 'pyq')).toBe(true);
    expect((await latest(null, 2)).every((row) => row.semester === 2)).toBe(true);
    const next = await feed(
      student,
      all[4]!.as_of,
      all[4]!.score,
      all[4]!.id,
      5,
      null,
      null,
      null,
      true,
    );
    expect(next.map((row) => row.id)).toEqual(all.slice(5, 10).map((row) => row.id));
  });

  it('shows likes and saves of the person asking', async () => {
    await call(student, 'set_liked', target.id, true);
    await call(student, 'set_saved', target.id, true);
    const mine = (await feed(student)).find((row) => row.id === target.id);
    expect(mine).toMatchObject({ liked: true, saved: true, uploader_id: null });
    await call(student, 'set_liked', target.id, false);
  });

  it('pages without repeats or gaps', async () => {
    await db.query(
      `update student_academic_profiles set minor_subject_id = null where user_id = $1`,
      [student],
    );
    const all = (await feed(student, null, null, null, 50)).map((row) => row.id);
    const seen: string[] = [];
    let last: FeedRow | undefined;
    do {
      const page = await feed(
        student,
        last?.as_of ?? null,
        last?.score ?? null,
        last?.id ?? null,
        3,
      );
      seen.push(...page.map((row) => row.id));
      last = page.length === 3 ? page[2] : undefined;
    } while (last);
    expect(all.length).toBeGreaterThan(6);
    expect(seen).toEqual(all);
  });

  it('drops what was dismissed until it is reset, and what is no longer published', async () => {
    const [first, second] = await feed(student);
    await call(student, 'dismiss_material', first!.id);
    const ids = async () => (await feed(student)).map((row) => row.id);
    expect(await ids()).not.toContain(first!.id);
    await call(student, 'reset_feed');
    expect(await ids()).toContain(first!.id);
    await db.query(`update materials set status = 'hidden' where id = $1`, [second!.id]);
    expect(await ids()).not.toContain(second!.id);
    await db.query(`update materials set status = 'published' where id = $1`, [second!.id]);
  });

  it('follows what a teacher teaches, and leaves out their own uploads', async () => {
    expect(await feed(teacher)).toEqual([]);
    await db.query(`insert into teacher_profiles (user_id) values ($1)`, [teacher]);
    await db.query(
      `insert into teacher_subjects (teacher_id, university_id, subject_id) values ($1, $2, $3)`,
      [teacher, target.university_id, target.subject_id],
    );
    const before = await feed(teacher);
    expect(before[0]!.reasons).toEqual(['subject', 'university']);
    await db.query(`update materials set uploader_id = $1 where id = $2`, [teacher, before[0]!.id]);
    expect((await feed(teacher)).map((row) => row.id)).not.toContain(before[0]!.id);
  });
});

describe('saved material', () => {
  it('is private, safe to repeat, and hides what was taken down', async () => {
    const saved = async (user: string) =>
      (await call<{ id: string }>(user, 'my_library', 'saved')).map((row) => row.id);
    await call(student, 'set_saved', target.id, true);
    await call(student, 'set_saved', target.id, true);
    expect(await saved(student)).toEqual([target.id]);
    expect(await saved(teacher)).toEqual([]);
    await db.query(`update materials set status = 'hidden' where id = $1`, [target.id]);
    expect(await saved(student)).toEqual([]);
    await expect(call(teacher, 'set_saved', target.id, true)).rejects.toThrow(
      'MATERIAL_UNAVAILABLE',
    );
    await db.query(`update materials set status = 'published' where id = $1`, [target.id]);
    await call(student, 'set_saved', target.id, false);
    expect(await saved(student)).toEqual([]);
  });
});

describe('requests', () => {
  const details = (extra: object = {}) => ({
    university_id: target.university_id,
    college_id: target.college_id,
    subject_id: target.subject_id,
    semester: target.semester,
    title: 'Unit 3 paper',
    material_type: 'pyq',
    details: 'Roll 42 asked me',
    ...extra,
  });
  const ask = async (user: string, extra: object = {}) =>
    (await call<{ create_request: string }>(user, 'create_request', details(extra)))[0]!
      .create_request;
  const list = (user: string, scope: string) =>
    call<{ id: string; mine: boolean; details: string | null; material_slug: string | null }>(
      user,
      'list_requests',
      scope,
    );

  it('shows others what is missing, but not who asked or what they wrote', async () => {
    const id = await ask(student);
    const seen = (await list(teacher, 'open')).find((row) => row.id === id)!;
    expect(seen).toMatchObject({ mine: false, details: null });
    expect(Object.keys(seen).join()).not.toMatch(/requester/);
    expect((await list(student, 'mine'))[0]).toMatchObject({ id, details: 'Roll 42 asked me' });
  });

  it('accepts a typed college, and refuses bad details, repeats and floods', async () => {
    await ask(student, { college_id: null, college_other: 'Unlisted  College' });
    await expect(ask(student)).rejects.toThrow('ALREADY_REQUESTED');
    for (const bad of [{ title: 'x' }, { semester: 12 }, { material_type: 'gossip' }]) {
      await expect(ask(student, bad), JSON.stringify(bad)).rejects.toThrow('DETAILS_INVALID');
    }
    for (const title of ['Two', 'Three', 'Four', 'Five']) await ask(student, { title });
    await expect(ask(student, { title: 'Six' })).rejects.toThrow('RATE_LIMITED');
  });

  it('is answered with published material on the same subject, by the requester or an admin', async () => {
    const id = await ask(student);
    const answer = (user: string, slug: string) =>
      call(user, 'resolve_request', id, 'fulfilled', slug, null);
    await expect(answer(teacher, target.slug)).rejects.toThrow('NOT_ALLOWED');
    const { rows } = await db.query<{ slug: string }>(
      `select slug from materials where status = 'published' and subject_id <> $1 limit 1`,
      [target.subject_id],
    );
    await expect(answer(student, rows[0]!.slug)).rejects.toThrow('ANSWER_INVALID');
    await expect(answer(student, 'demo-46')).rejects.toThrow('ANSWER_INVALID');
    await answer(admin, target.slug);
    expect((await list(student, 'mine'))[0]).toMatchObject({ material_slug: target.slug });
    await expect(answer(student, target.slug)).rejects.toThrow('ALREADY_REVIEWED');
    const log = await call<{ action: string }>(admin, 'admin_audit');
    expect(log[0]!.action).toBe('request.fulfilled');
  });

  it('can be closed by the requester but only turned down by an admin, with a reason', async () => {
    const id = await ask(student);
    const resolve = (user: string, status: string, note: string | null = null) =>
      call(user, 'resolve_request', id, status, null, note);
    await expect(resolve(student, 'rejected', 'x')).rejects.toThrow('NOT_ALLOWED');
    await expect(resolve(admin, 'rejected')).rejects.toThrow('REASON_REQUIRED');
    await resolve(student, 'closed');
    expect((await list(teacher, 'open')).map((row) => row.id)).not.toContain(id);
  });

  it('points out what already exists', async () => {
    await ask(student);
    const [row] = await call<{
      request_suggestions: { materials: { slug: string }[]; requests: unknown[] };
    }>(teacher, 'request_suggestions', target.university_id, target.subject_id, target.semester);
    expect(row!.request_suggestions.materials.map((item) => item.slug)).toContain(target.slug);
    expect(row!.request_suggestions.requests.length).toBeGreaterThan(0);
  });
});

describe('quote of the day', () => {
  const save = (text: string, active = true, date: string | null = null) =>
    call(admin, 'admin_save_quote', null, text, null, 'en', active, date);
  const today = async (language = 'en') =>
    (
      await call<{ quote_of_the_day: { text: string } | null }>(
        student,
        'quote_of_the_day',
        language,
      )
    )[0]!.quote_of_the_day;

  it('stays the same all day, prefers one set for the date, and may be missing', async () => {
    expect(await today()).toBeNull();
    await save('Hidden test line', false);
    expect(await today()).toBeNull();
    await save('First test line');
    await save('Second test line');
    const first = await today();
    expect(first).not.toBeNull();
    expect(await today()).toEqual(first);
    const { rows } = await db.query<{ d: string }>(
      `select (now() at time zone 'Asia/Kolkata')::date::text d`,
    );
    await save('Line for today', true, rows[0]!.d);
    expect(await today()).toMatchObject({ text: 'Line for today' });
    await expect(save('Another', true, rows[0]!.d)).rejects.toThrow('DATE_TAKEN');
    expect(await today('ur')).toBeNull();
  });
});

it('is closed to visitors and suspended accounts, with no way into the tables', async () => {
  await suspend(student);
  for (const [fn, ...args] of [
    ['my_feed'],
    ['set_saved', target.id, true],
    ['my_library', 'saved'],
    ['create_request', {}],
    ['list_requests'],
    ['reset_feed'],
  ] as [string, ...unknown[]][]) {
    await expect(call(student, fn, ...args), fn).rejects.toThrow('NOT_ALLOWED');
    await expect(call(null, fn, ...args), fn).rejects.toThrow(/permission denied/);
  }
  for (const table of [
    'material_saves',
    'material_dismissals',
    'material_requests',
    'daily_quotes',
  ]) {
    await expect(queryAs(db, admin, `select * from ${table}`), table).rejects.toThrow(
      /permission denied/,
    );
  }
});
