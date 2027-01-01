import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';

const root = fileURLToPath(new URL('..', import.meta.url));

/** The parts of Supabase the migrations rely on, including its broad default grants. */
const supabaseStandIn = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text unique,
    raw_user_meta_data jsonb default '{}'
  );
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`;

export async function createDatabase() {
  const db = new PGlite({ extensions: { pg_trgm } });
  await db.exec(supabaseStandIn);
  for (const file of readdirSync(`${root}/migrations`).sort()) {
    await db.exec(readFileSync(`${root}/migrations/${file}`, 'utf8'));
  }
  return db;
}

export const seedSql = () => readFileSync(`${root}/seed.sql`, 'utf8');
export const demoSql = () => readFileSync(`${root}/demo.sql`, 'utf8');

/** A sign-in moments ago with both steps, unless a test says otherwise. */
export const freshToken = () => ({
  aal: 'aal2',
  amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) }],
});

/** Runs one query the way the browser would: as a visitor (null) or a signed-in person. */
export async function queryAs<T>(
  db: PGlite,
  userId: string | null,
  sql: string,
  params: unknown[] = [],
  token: object = freshToken(),
) {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId ?? '']);
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [
      userId ? JSON.stringify(token) : '',
    ]);
    await tx.exec(`set local role ${userId ? 'authenticated' : 'anon'}`);
    return tx.query<T>(sql, params);
  });
}
