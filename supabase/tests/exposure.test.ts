import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, expect, it } from 'vitest';
import { createDatabase } from './database';

// What browsers can reach, read from the database itself. A new table or function that is
// opened by accident fails here, even if nobody wrote a test for it.
let db: PGlite;
beforeAll(async () => {
  db = await createDatabase();
}, 60_000);
const list = async (sql: string) =>
  (await db.query<{ item: string }>(sql)).rows.map((row) => row.item);
const callable = (role: string) =>
  list(`select proname as item from pg_proc p
    where pronamespace = 'public'::regnamespace and has_function_privilege('${role}', oid, 'execute')
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
    order by 1`);
const readable = (role: string) =>
  list(`select relname as item from pg_class where relnamespace = 'public'::regnamespace
    and relkind in ('r', 'v', 'm') and has_table_privilege('${role}', oid, 'select') order by 1`);

it('protects every table with row level security', async () => {
  expect(
    await list(`select relname as item from pg_class where relnamespace = 'public'::regnamespace
      and relkind = 'r' and not relrowsecurity`),
  ).toEqual([]);
});

it('lets visitors read only the lists and the published catalogue', async () => {
  expect(await callable('anon')).toEqual([
    'check_request',
    'colleges_for_university',
    'contributors',
    'home_institutions',
    'material_by_slug',
    'search_materials',
    'sitemap_paths',
  ]);
  expect(await readable('anon')).toEqual([
    'college_programmes',
    'college_university_mappings',
    'colleges',
    'programme_subject_options',
    'programmes',
    'streams',
    'subject_streams',
    'subjects',
    'universities',
  ]);
});

it('never offers the functions of the file service to a browser', async () => {
  expect((await callable('authenticated')).filter((name) => name.startsWith('service_'))).toEqual(
    [],
  );
});

it('lets members write directly to four fields of their profile and nothing else', async () => {
  expect(
    await list(`select distinct c.relname || '.' || a.attname as item
      from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and (
        has_column_privilege('authenticated', c.oid, a.attnum, 'insert, update')
        or has_column_privilege('anon', c.oid, a.attnum, 'insert, update')) order by 1`),
  ).toEqual(['profiles.bio', 'profiles.display_name', 'profiles.is_public', 'profiles.username']);
  expect(
    await list(`select r || ' ' || relname as item from pg_class, unnest(array['anon',
        'authenticated']) r where relnamespace = 'public'::regnamespace and relkind = 'r'
      and has_table_privilege(r, oid, 'delete, truncate')`),
  ).toEqual([]);
});

it('fixes the search path of every function that runs with extra rights', async () => {
  expect(
    await list(`select proname as item from pg_proc where prosecdef
      and pronamespace in ('public'::regnamespace, 'private'::regnamespace)
      and not coalesce(proconfig::text, '') like '%search_path%'`),
  ).toEqual([]);
});
