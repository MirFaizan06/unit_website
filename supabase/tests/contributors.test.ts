import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, demoSql, queryAs, seedSql } from './database';

type Person = {
  id: string | null;
  name: string;
  account_type: string;
  published: number;
  downloads: number;
  subjects: string[];
};
type Thanks = { total: number; published: number; downloads: number; people: Person[] };

let db: PGlite;
let open: string;
let hidden: string;
let taken = 0;

async function person(name: string, type: string, isPublic: boolean) {
  const { rows } = await db.query<{ id: string }>(
    `insert into auth.users default values returning id`,
  );
  const id = rows[0]!.id;
  await db.query(
    `update profiles set account_type = $2, display_name = $3, is_public = $4 where id = $1`,
    [id, type, name, isPublic],
  );
  return id;
}
async function publish(user: string, name: string, number: number, status = 'published') {
  await db.query(
    `insert into materials (slug, title, material_type, university_id, subject_id, semester,
       provenance_status, uploader_id, uploader_display, object_key, mime_type, file_size_bytes,
       status, published_at, download_count)
     select 'thanks-' || ($2::int + n), 'Copy', 'notes', university_id, subject_id, semester,
       'unverified', $1, $5, 'thanks/' || ($2::int + n), mime_type, 1000, $4,
       case when $4 = 'published' then now() end, 5
     from materials, generate_series(1, $3::int) n where slug = 'demo-1'`,
    [user, taken, number, status, name],
  );
  taken += number;
}
const thanks = async (viewer: string | null) =>
  (await queryAs<{ contributors: Thanks }>(db, viewer, 'select contributors()')).rows[0]!
    .contributors;

beforeAll(async () => {
  db = await createDatabase();
  await db.exec(seedSql());
  await db.exec(demoSql());
  await db.query(`update materials set uploader_id = null`);
  open = await person('Asha', 'student', true);
  hidden = await person('Bilal', 'institution', false);
  await publish(open, 'Asha', 1);
  await publish(hidden, 'Bilal', 2);
}, 60_000);

describe('the page that thanks contributors', () => {
  it('lists everyone with published material, most first, without leading visitors to a profile', async () => {
    const { people, ...totals } = await thanks(null);
    expect(totals).toEqual({ total: 2, published: 3, downloads: 15 });
    expect(people.map(({ name, id, published }) => [name, id, published])).toEqual([
      ['Bilal', null, 2],
      ['Asha', null, 1],
    ]);
    expect(people[0]!.subjects).toHaveLength(1);
  });

  it('links only to profiles the member may open', async () => {
    const viewer = await person('Viewer', 'student', true);
    const ids = async () => (await thanks(viewer)).people.map(({ id }) => id);
    expect(await ids()).toEqual([null, open]);
    await queryAs(db, viewer, 'select set_blocked($1, true)', [open]);
    expect(await ids()).toEqual([null]);
  });

  it('leaves out unpublished work, admins and suspended people', async () => {
    await publish(await person('Waiting', 'student', true), 'Waiting', 1, 'pending_review');
    await publish(await person('Boss', 'admin', true), 'Boss', 1);
    const gone = await person('Gone', 'student', true);
    await publish(gone, 'Gone', 1);
    await db.query(`update profiles set account_status = 'suspended' where id = $1`, [gone]);
    expect((await thanks(null)).people.map(({ name }) => name)).toEqual(['Bilal', 'Asha']);
  });
});

describe('limits on repeated requests', () => {
  const check = (method: string, readOnly = false, user = open) =>
    db.transaction(async (tx) => {
      if (readOnly) await tx.exec('set transaction read only');
      await tx.query(
        `select set_config('request.jwt.claim.sub', $1, true),
        set_config('request.method', $2, true)`,
        [user, method],
      );
      await tx.exec('set local role authenticated');
      await tx.query('select public.check_request()');
    });
  const fill = (action: string, hits: number) =>
    db.query(
      `insert into private.request_counts values ($1, $2, date_trunc('minute', clock_timestamp()), $3)
       on conflict (user_id, action) do update
       set hits = excluded.hits, window_start = excluded.window_start`,
      [open, action, hits],
    );

  it('stops a flood of changes, for that person only, and never reading', async () => {
    await check('POST');
    await fill('change', 120);
    await expect(check('POST')).rejects.toMatchObject({ code: 'PT429', message: 'RATE_LIMITED' });
    await check('GET');
    await check('POST', true);
    await check('POST', false, hidden);
  });

  it('starts again with the next minute', async () => {
    await fill('change', 120);
    await db.query(
      `update private.request_counts set window_start = window_start - interval '1 minute'`,
    );
    await check('POST');
  });

  it('stops collecting names through the people search', async () => {
    await fill('find_people', 40);
    await expect(queryAs(db, open, `select find_people('as')`)).rejects.toThrow('RATE_LIMITED');
  });

  it('lets the file service through', async () => {
    await db.transaction(async (tx) => {
      await tx.query(`select set_config('request.method', 'POST', true)`);
      await tx.exec('set local role service_role');
      await tx.query('select public.check_request()');
    });
  });
});
