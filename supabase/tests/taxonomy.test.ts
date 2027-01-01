import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, queryAs, seedSql } from './database';

let db: PGlite;
type College = { name: string; link: 'linked' | 'legacy' | 'other' };

beforeAll(async () => {
  db = await createDatabase();
  await db.exec(seedSql());
}, 60_000);

const collegesFor = async (university: string) =>
  (
    await queryAs<College>(
      db,
      null,
      `select name, link from colleges_for_university((select id from universities where source_id = $1))`,
      [university],
    )
  ).rows;

const count = async (table: string) =>
  (await db.query<{ n: number }>(`select count(*)::int n from ${table}`)).rows[0]!.n;

describe('college data', () => {
  it('can be imported twice without creating duplicates', async () => {
    const tables = ['universities', 'colleges', 'college_university_mappings', 'subjects'];
    const before = await Promise.all(tables.map(count));
    await db.exec(seedSql());
    expect(await Promise.all(tables.map(count))).toEqual(before);
    expect(before).toEqual([14, 149, 17, 74]);
  });

  it('has no repeated college names', async () => {
    const { rows } = await db.query(
      `select lower(name) from colleges group by 1 having count(*) > 1`,
    );
    expect(rows).toEqual([]);
  });

  it('marks nothing as verified', async () => {
    const { rows } = await db.query(`select 1 from colleges where verification = 'verified'`);
    expect(rows).toEqual([]);
  });
});

describe('colleges for a university', () => {
  it('lists linked colleges first and still returns the rest', async () => {
    const rows = await collegesFor('cluster-univ-srinagar');
    expect(rows.slice(0, 5).every((row) => row.link === 'linked')).toBe(true);
    expect(rows.slice(5).every((row) => row.link === 'other')).toBe(true);
    expect(rows).toHaveLength(149);
  });

  it('separates links that only apply to older cohorts', async () => {
    const rows = await collegesFor('univ-kashmir');
    expect(rows.filter((row) => row.link === 'linked')).toHaveLength(2);
    expect(rows.filter((row) => row.link === 'legacy')).toHaveLength(5);
  });

  it('claims no links for a university that has none', async () => {
    const rows = await collegesFor('smvdu');
    expect(rows.every((row) => row.link === 'other')).toBe(true);
  });

  it('ignores links that have ended', async () => {
    await db.exec(`begin; update college_university_mappings set valid_to = '2020-01-01'
      where source_id = 'rel-0001'`);
    const { rows } = await db.query<College>(
      `select link from colleges_for_university((select id from universities where source_id = 'cluster-univ-srinagar')) where link = 'linked'`,
    );
    await db.exec('rollback');
    expect(rows).toHaveLength(4);
  });
});

describe('student record rules', () => {
  const insert = (columns: string, values: string) =>
    db.transaction(async (tx) => {
      const { rows } = await tx.query<{ id: string }>(
        `insert into auth.users default values returning id`,
      );
      await tx.query(
        `insert into student_academic_profiles (user_id, ${columns}) values ($1, ${values})`,
        [rows[0]!.id],
      );
    });
  const subject = `(select id from subjects limit 1)`;
  const college = `(select id from colleges limit 1)`;

  it.each([
    ['semester, major_ct1_subject_id', `1, ${subject}`],
    ['semester, vac1_subject_id', `3, ${subject}`],
    ['semester, md_subject_id', `4, ${subject}`],
  ])('rejects a slot from the wrong semester: %s = %s', async (columns, values) => {
    await expect(insert(columns, values)).rejects.toThrow(/slots_match_semester/);
  });

  it('accepts slots from the right semester', async () => {
    await insert('semester, vac1_subject_id', `2, ${subject}`);
    await insert('semester, skill_subject_id', `3, ${subject}`);
    await insert('semester, major_ct3_subject_id', `6, ${subject}`);
  });

  it('accepts a typed college, but not together with a listed one', async () => {
    await insert('college_other', `'A college that is not listed'`);
    await expect(insert('college_id, college_other', `${college}, 'Another'`)).rejects.toThrow(
      /one_college_source/,
    );
  });
});
