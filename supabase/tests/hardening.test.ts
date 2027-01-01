import { readFileSync } from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, demoSql, freshToken, queryAs, seedSql } from './database';

let db: PGlite;
beforeAll(async () => {
  db = await createDatabase();
  await db.exec(seedSql());
  await db.exec(demoSql());
}, 60_000);

const one = async <T>(sql: string, params: unknown[] = []) =>
  (await db.query<T>(sql, params)).rows[0]!;
const count = async (from: string, params: unknown[] = []) =>
  (await one<{ n: number }>(`select count(*)::int n from ${from}`, params)).n;
let made = 0;
async function person(type = 'student') {
  const { id } = await one<{ id: string }>(
    `insert into auth.users (raw_user_meta_data) values ('{"display_name": "Asha"}') returning id`,
  );
  await db.query(`update profiles set account_type = $2 where id = $1`, [id, type]);
  return id;
}
async function material(uploader: string, status: string, reviewed = 'now()') {
  const key = `test-${++made}`;
  const { id } = await one<{ id: string }>(
    `insert into materials (slug, title, material_type, university_id, subject_id, semester,
       provenance_status, uploader_id, uploader_display, object_key, mime_type, file_size_bytes,
       status, published_at, reviewed_at)
     select $2, 'Copy', 'notes', university_id, subject_id, semester, 'unverified', $1, 'Asha', $2,
       mime_type, 1000, $3, now(), ${reviewed} from materials where slug = 'demo-1' returning id`,
    [uploader, key, status],
  );
  return { id, key };
}
const leftovers = async () =>
  (await db.query<{ object_key: string }>(`select object_key from leftover_files`)).rows.map(
    (row) => row.object_key,
  );

describe('two-step sign-in for admins', () => {
  it('refuses every admin action with only a password', async () => {
    const admin = await person('admin');
    for (const token of [{}, { aal: 'aal1' }]) {
      await expect(queryAs(db, admin, `select admin_overview()`, [], token)).rejects.toThrow(
        'NOT_ALLOWED',
      );
      const others = await queryAs(db, admin, `select id from profiles`, [], token);
      expect(others.rows).toEqual([{ id: admin }]);
    }
    await expect(queryAs(db, admin, `select admin_overview()`)).resolves.toBeDefined();
  });

  it('gives nothing extra to a member who uses it', async () => {
    await expect(queryAs(db, await person(), `select admin_overview()`)).rejects.toThrow(
      'NOT_ALLOWED',
    );
  });
});

describe('deleting an account', () => {
  const remove = (user: string | null, token?: object) =>
    queryAs(db, user, `select delete_my_account()`, [], token);

  it('removes everything personal and keeps published material without the name', async () => {
    const asha = await person();
    const bilal = await person();
    const published = await material(asha, 'published');
    const waiting = await material(asha, 'pending_review');
    await db.query(`update profiles set is_public = true`);
    await queryAs(db, asha, `select set_following($1, true)`, [bilal]);
    await queryAs(db, bilal, `select set_following($1, true)`, [asha]);
    await db.query(
      `insert into upload_intents (user_id, object_key, content_type, declared_bytes, metadata)
       values ($1, 'test/unfinished', 'application/pdf', 1, '{}')`,
      [asha],
    );
    await remove(asha);

    expect(await count(`auth.users where id = $1`, [asha])).toBe(0);
    expect(await count(`profiles where id = $1`, [asha])).toBe(0);
    expect(await count(`follows where $1 in (follower_id, following_id)`, [asha])).toBe(0);
    expect(
      await one(`select uploader_id, uploader_display, status from materials where id = $1`, [
        published.id,
      ]),
    ).toEqual({ uploader_id: null, uploader_display: 'Former member', status: 'published' });
    expect(await count(`materials where id = $1`, [waiting.id])).toBe(0);
    expect(await leftovers()).toEqual(expect.arrayContaining([waiting.key, 'test/unfinished']));
    expect(await leftovers()).not.toContain(published.key);
    expect(await count(`profiles where id = $1`, [bilal])).toBe(1);
  });

  it('needs a recent sign-in, and is not for visitors or admins', async () => {
    const asha = await person();
    const old = { amr: [{ method: 'password', timestamp: Date.now() / 1000 - 3600 }] };
    await expect(remove(asha, old)).rejects.toThrow('SIGN_IN_AGAIN');
    await expect(remove(asha, {})).rejects.toThrow('SIGN_IN_AGAIN');
    await expect(remove(null)).rejects.toThrow('permission denied');
    await expect(remove(await person('admin'))).rejects.toThrow('NOT_ALLOWED');
    expect(await count(`profiles where id = $1`, [asha])).toBe(1);
  });
});

describe('cleaning up', () => {
  const begin = async (user: string) =>
    (await one<{ keys: string[] }>(`select service_begin_cleanup($1) keys`, [user])).keys;

  it('deletes only what is past its time, and forgets a file once it is gone', async () => {
    const admin = await person('admin');
    const asha = await person();
    const ago = (days: number) => `now() - interval '${days} days'`;
    const refusedOld = await material(asha, 'rejected', ago(91));
    const refusedNew = await material(asha, 'rejected', ago(89));
    const removedOld = await material(asha, 'removed', ago(181));
    const removedNew = await material(asha, 'removed', ago(179));
    const hidden = await material(asha, 'hidden', ago(900));
    const published = await material(asha, 'published', ago(900));
    const intent = (key: string, expires: string, done: string, of: string | null) =>
      db.query(
        `insert into upload_intents (user_id, object_key, content_type, declared_bytes, metadata,
           expires_at, consumed_at, material_id)
         values ($1, $2, 'application/pdf', 1, '{}', ${expires}, ${done}, $3)`,
        [asha, key, of],
      );
    await intent('test/abandoned', ago(2), 'null', null);
    await intent('test/in-progress', 'now()', 'null', null);
    await intent(published.key, ago(40), ago(40), published.id);

    const keys = await begin(admin);
    expect(keys).toEqual(
      expect.arrayContaining([refusedOld.key, removedOld.key, 'test/abandoned']),
    );
    for (const kept of [refusedNew, removedNew, hidden, published]) {
      expect(keys).not.toContain(kept.key);
      expect(await count(`materials where id = $1`, [kept.id])).toBe(1);
    }
    expect(keys).not.toContain('test/in-progress');
    await db.query(`select service_finish_cleanup($1, $2)`, [admin, keys]);
    expect(await begin(admin)).toEqual([]);
  });

  it('is only for admins, and never from a browser', async () => {
    await expect(begin(await person())).rejects.toThrow('NOT_ALLOWED');
    const admin = await person('admin');
    await expect(
      queryAs(db, admin, `select service_begin_cleanup($1)`, [admin], freshToken()),
    ).rejects.toThrow('permission denied');
  });
});

it('lists only published material, and places that have some, for search engines', async () => {
  const hidden = await material(await person(), 'hidden');
  const { rows } = await queryAs<{ paths: string[] }>(db, null, `select sitemap_paths() paths`);
  const paths = rows[0]!.paths;
  expect(paths).toContain('/materials/demo-1');
  expect(paths).not.toContain(`/materials/${hidden.key}`);
  expect(paths.some((path) => path.startsWith('/universities/'))).toBe(true);
  expect(paths.length).toBeLessThan(200);
});

it('never empties a project that has accounts before a restore', async () => {
  const script = readFileSync(new URL('../before-restore.sql', import.meta.url), 'utf8');
  await person();
  await expect(db.exec(script)).rejects.toThrow('already has accounts');
  const fresh = await createDatabase();
  await fresh.exec(script);
  const { rows } = await fresh.query(`select 1 from platform_settings`);
  expect(rows).toEqual([]);
}, 60_000);
