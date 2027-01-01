import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, demoSql, queryAs, seedSql } from './database';

let db: PGlite;
let admin: string;
type Row = {
  id: string;
  slug: string;
  title: string;
  material_type: string;
  semester: number;
  exam_year: number | null;
  subject_name: string;
  college_name: string | null;
  university_name: string;
  cursor_at: string;
};

beforeAll(async () => {
  db = await createDatabase();
  await db.exec(seedSql());
  await db.exec(demoSql());
  const { rows } = await db.query<{ id: string }>(
    `insert into auth.users default values returning id`,
  );
  admin = rows[0]!.id;
  await db.query(`update profiles set account_type = 'admin' where id = $1`, [admin]);
}, 60_000);

async function search(args: Record<string, unknown> = {}, user: string | null = null) {
  const names = Object.keys(args);
  const list = names.map((name, index) => `p_${name} => $${index + 1}`).join(', ');
  return (
    await queryAs<Row>(db, user, `select * from search_materials(${list})`, Object.values(args))
  ).rows;
}

describe('visibility', () => {
  it('shows only published material, even to an admin', async () => {
    expect(await search({ limit: 50 })).toHaveLength(45);
    expect(await search({ limit: 50 }, admin)).toHaveLength(45);
  });

  it('hides unpublished rows from direct reads and by address', async () => {
    const direct = await queryAs(db, null, `select id from materials`);
    expect(direct.rows).toHaveLength(45);
    for (const slug of ['demo-46', 'demo-47', 'demo-48']) {
      const { rows } = await queryAs<{ m: unknown }>(db, null, `select material_by_slug($1) m`, [
        slug,
      ]);
      expect(rows[0]!.m).toBeNull();
    }
  });

  it.each(['object_key', 'file_sha256', 'uploader_id', 'review_note', '*'])(
    'does not let the browser read %s',
    async (column) => {
      await expect(queryAs(db, null, `select ${column} from materials`)).rejects.toThrow(
        /permission denied/,
      );
      await expect(queryAs(db, admin, `select ${column} from materials`)).rejects.toThrow(
        /permission denied/,
      );
    },
  );

  it('does not let the browser publish or change counts', async () => {
    for (const change of [`status = 'published'`, `download_count = 99`]) {
      await expect(queryAs(db, admin, `update materials set ${change}`)).rejects.toThrow(
        /permission denied/,
      );
    }
  });

  it('refuses a practice paper that is not labelled as team made', async () => {
    await expect(
      db.query(`update materials set provenance_status = 'source_checked' where slug = 'demo-2'`),
    ).rejects.toThrow(/practice_is_team_made/);
  });
});

describe('search and filters', () => {
  it('matches words across subject, semester and type, in any order', async () => {
    const all = await search({ limit: 50 });
    const target = all.find((row) => row.material_type === 'pyq')!;
    const rows = await search({
      query: `semester ${target.semester}  ${target.subject_name.toUpperCase()} past`,
      limit: 50,
    });
    expect(rows.map((row) => row.id)).toContain(target.id);
    for (const row of rows) {
      expect(row).toMatchObject({ semester: target.semester, material_type: 'pyq' });
    }
  });

  it('finds a college by its full or short form', async () => {
    const short = await search({ query: 'gdc bemina', limit: 50 });
    const full = await search({ query: 'government degree college bemina', limit: 50 });
    expect(short.length).toBeGreaterThan(0);
    expect(full).toEqual(short);
  });

  it.each(['%', '_', '\\', "'; drop table materials; --"])(
    'treats %s as plain text',
    async (query) => {
      expect(await search({ query })).toEqual([]);
    },
  );

  it('treats an empty search as no search', async () => {
    expect(await search({ query: '   ', limit: 50 })).toHaveLength(45);
  });

  it('applies each filter, and all of them together', async () => {
    const all = await search({ limit: 50 });
    const slug = (text: string) =>
      text
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
    const target = all.find((row) => row.exam_year && row.college_name)!;
    const filters = {
      university: [slug(target.university_name), 'university_name'],
      college: [slug(target.college_name!), 'college_name'],
      subject: [slug(target.subject_name), 'subject_name'],
      semester: [target.semester, 'semester'],
      type: [target.material_type, 'material_type'],
      year: [target.exam_year, 'exam_year'],
    } as const;
    for (const [name, [value, field]] of Object.entries(filters)) {
      const rows = await search({ [name]: value, limit: 50 });
      expect(rows).toEqual(all.filter((row) => row[field] === target[field]));
    }
    const together = Object.fromEntries(
      Object.entries(filters).map(([name, [value]]) => [name, value]),
    );
    expect((await search(together)).map((row) => row.id)).toContain(target.id);
    expect(await search({ ...together, university: 'no-such-place' })).toEqual([]);
  });
});

describe('pages', () => {
  it('walks the whole list once, in order, though some rows share a timestamp', async () => {
    const seen: string[] = [];
    let last: Row | undefined;
    do {
      const page = await search(
        last ? { after_at: last.cursor_at, after_id: last.id, limit: 7 } : { limit: 7 },
      );
      seen.push(...page.map((row) => row.id));
      last = page.length === 7 ? page.at(-1) : undefined;
    } while (last);
    expect(seen).toEqual((await search({ limit: 50 })).map((row) => row.id));
  });

  it('caps the page size', async () => {
    await db.exec(`begin; insert into materials (slug, title, material_type, university_id, subject_id,
      semester, uploader_display, object_key, mime_type, file_size_bytes, status, published_at)
      select 'extra-' || n, 'Extra', 'notes', (select id from universities limit 1),
      (select id from subjects limit 1), 1, 'x', 'x', 'application/pdf', 1, 'published', now()
      from generate_series(1, 20) n`);
    const { rows } = await db.query(`select 1 from search_materials(p_limit => 1000)`);
    await db.exec('rollback');
    expect(rows).toHaveLength(50);
  });
});

it('keeps showing material whose subject, college or university was retired', async () => {
  const own = await createDatabase();
  await own.exec(seedSql());
  await own.exec(demoSql());
  const count = async () =>
    (await queryAs(own, null, `select 1 from search_materials(p_limit => 50)`)).rows.length;
  const before = await count();
  for (const table of ['subjects', 'colleges', 'universities']) {
    await own.exec(`update ${table} set status = 'inactive'`);
  }
  expect(await count()).toBe(before);
  const { rows } = await queryAs<{ r: object | null }>(
    own,
    null,
    `select material_by_slug('demo-1') r`,
  );
  expect(rows[0]?.r).not.toBeNull();
  const hidden = await queryAs<{ r: object | null }>(
    own,
    null,
    `select material_by_slug('demo-47') r`,
  );
  expect(hidden.rows[0]?.r).toBeNull();
}, 60_000);
