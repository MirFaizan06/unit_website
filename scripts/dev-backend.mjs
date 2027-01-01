// DEVELOPMENT ONLY. A small stand-in for Supabase, so the app can be tried without
// an account. It also runs the real file service (services/files) with files kept on this
// computer instead of R2, and the real migrations and row level security in an embedded
// Postgres. Everything is kept in the temporary folder, so accounts are still there after a
// restart. It starts fresh when the migrations or demo data change, or with npm run dev:reset.
// Passwords are not checked for strength beyond length, tokens are throwaway, and it only
// listens on this computer. Run: npm run dev:local
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { DatabaseError, handle } from '../services/files/src/app.ts';

const PORT = 54321;
const APP = 'http://localhost:5173';
const root = fileURLToPath(new URL('../supabase/', import.meta.url));

const sql = [
  ...readdirSync(`${root}migrations`)
    .sort()
    .map((file) => `migrations/${file}`),
  'seed.sql',
  'demo.sql',
  'demo-course.sql',
].map((file) => readFileSync(`${root}${file}`, 'utf8'));

// One folder for each version of the tables and demo data.
const home = join(tmpdir(), 'academic-resources-local');
const version = createHash('sha256').update(sql.join('')).digest('hex').slice(0, 12);
const folder = join(home, version);
if (process.argv.includes('--reset')) {
  rmSync(home, { recursive: true, force: true });
  console.log('The local test data is erased. Run npm run dev:local to start fresh.');
  process.exit();
}

// Listening comes first, and requests wait: a page opened early is slow instead of failing.
let start;
const ready = new Promise((resolve) => (start = resolve));
const server = createServer(async (request, response) => (await ready)(request, response));
server.on('error', (error) => {
  console.error(
    error.code === 'EADDRINUSE'
      ? 'The test database is already running in another window.'
      : error.message,
  );
  process.exit(1);
});
await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve));

const stateFile = join(folder, 'state.json'); // written last, so it also marks a finished set-up
const isNew = !existsSync(stateFile);
if (isNew) {
  rmSync(home, { recursive: true, force: true });
  mkdirSync(join(folder, 'files'), { recursive: true });
}
const kept = isNew ? null : JSON.parse(readFileSync(stateFile, 'utf8'));

const db = new PGlite(join(folder, 'db'), { extensions: { pg_trgm } });
if (isNew) {
  await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text unique,
    raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;`);
  for (const text of sql) await db.exec(text);
}

const passwords = new Map(kept?.passwords); // user id -> { salt, hash }, both base64
const sessions = new Map(kept?.sessions); // access or refresh token -> { id, aal, amr }
const factors = new Map(kept?.factors); // user id -> the authenticator app, if one was set up
const files = new Map(kept?.files); // object key -> { size, type, etag }, with the bytes on disk
let written = '';
function saveState() {
  const text = JSON.stringify({
    passwords: [...passwords],
    sessions: [...sessions],
    factors: [...factors],
    files: [...files],
  });
  if (text === written) return;
  writeFileSync(`${stateFile}.new`, text);
  renameSync(`${stateFile}.new`, stateFile);
  written = text;
}
const LOCAL_CODE = '000000'; // stands in for the code from an authenticator app

const setPassword = (id, password) => {
  const salt = randomBytes(16);
  passwords.set(id, {
    salt: salt.toString('base64'),
    hash: scryptSync(password, salt, 32).toString('base64'),
  });
};
const checkPassword = (id, password) => {
  const saved = passwords.get(id);
  if (!saved) return false;
  const hash = scryptSync(password, Buffer.from(saved.salt, 'base64'), 32);
  return timingSafeEqual(Buffer.from(saved.hash, 'base64'), hash);
};

// Accounts for trying uploads and review. They exist only in this local copy.
const TEST_PASSWORD = 'local-testing-only';
for (const type of isNew ? ['admin', 'student', 'institution'] : []) {
  const { rows } = await db.query(
    `insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`,
    [`${type}@example.test`, JSON.stringify({ display_name: `Test ${type}` })],
  );
  const { id } = rows[0];
  setPassword(id, TEST_PASSWORD);
  await db.query(`update public.profiles set account_type = $2 where id = $1`, [id, type]);
  if (type === 'student') {
    await db.query(
      `insert into public.student_academic_profiles (user_id, university_id, semester, onboarding_completed_at)
       select $1, id, 1, now() from public.universities order by name limit 1`,
      [id],
    );
    await db.query(
      `insert into public.user_capabilities (user_id, capability) values ($1, 'upload')`,
      [id],
    );
  }
  if (type === 'institution') {
    await db.query(
      `insert into public.institution_profiles
         (user_id, kind, university_id, contact_name, contact_role, status)
       select $1, 'university', id, 'Test contact', 'Librarian', 'verified'
       from public.universities order by name limit 1`,
      [id],
    );
    await db.query(
      `update public.profiles set is_verified = true, is_public = true where id = $1`,
      [id],
    );
  }
}

// Invented people for the contributors page. Nobody can sign in as them.
const demoPeople = [
  ['Demo Student One', 'student', true, 9],
  ['Demo Student Two', 'student', true, 3],
  ['Demo Student Three', 'student', false, 1],
];
for (const [display_name, type, isPublic, share] of isNew ? demoPeople : []) {
  const { rows } = await db.query(
    `insert into auth.users (raw_user_meta_data) values ($1) returning id`,
    [JSON.stringify({ display_name })],
  );
  const { id } = rows[0];
  await db.query(
    `update public.profiles set account_type = $2, is_public = $3, is_verified = $4 where id = $1`,
    [id, type, isPublic, false],
  );
  await db.query(
    `update public.materials set uploader_id = $1, uploader_display = $2 where id in (
       select id from public.materials where uploader_id is null
         and provenance_status <> 'team_created' order by md5(slug) limit $3)`,
    [id, display_name, share],
  );
}

/** A one-page PDF, so the demo rows have something to download. */
function demoPdf(text) {
  const content = `BT /F1 20 Tf 60 760 Td (${text}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(offset).padStart(10, '0')} 00000 n \n`;
  });
  const start = pdf.length;
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return Buffer.from(pdf);
}
const links = new Map(); // one-off link -> what it allows
const md5 = (value) => createHash('md5').update(value).digest('hex');
const onDisk = (key) => join(folder, 'files', md5(key));
function store(key, bytes, type) {
  writeFileSync(onDisk(key), bytes);
  files.set(key, { size: bytes.length, type, etag: md5(bytes) });
}
const demoFile = demoPdf('Demo file. Invented example, not real material.');
const demoRows = isNew ? (await db.query('select object_key from public.materials')).rows : [];
for (const { object_key } of demoRows) {
  store(object_key, demoFile, 'application/pdf');
  await db.query('update public.materials set file_etag = $2 where object_key = $1', [
    object_key,
    files.get(object_key).etag,
  ]);
}
saveState();

// Lists of plain values are database arrays; any other object is JSON.
const isJson = (value) =>
  value !== null &&
  typeof value === 'object' &&
  !(Array.isArray(value) && value.every((item) => typeof item !== 'object'));
const newLink = (seconds, allowed) => {
  const id = randomUUID();
  const expires = Date.now() + seconds * 1000;
  links.set(id, { ...allowed, expires });
  return {
    url: `http://localhost:${PORT}/storage/${id}`,
    expiresAt: new Date(expires).toISOString(),
  };
};
const fileService = {
  allowedOrigins: [APP],
  verifyToken: async (token) => {
    const session = sessions.get(token);
    return session ? { id: session.id, secondStep: session.aal === 'aal2' } : null;
  },
  withinLimit: async () => true,
  async callDatabase(fn, args) {
    const entries = Object.entries(args);
    const list = entries.map(([key], index) => `${name(key)} => $${index + 1}`).join(', ');
    try {
      return await db.transaction(async (tx) => {
        await tx.exec('set local role service_role');
        const { rows } = await tx.query(
          `select public.${name(fn)}(${list}) as result`,
          entries.map(([, value]) => (isJson(value) ? JSON.stringify(value) : value)),
        );
        return rows[0].result;
      });
    } catch (error) {
      throw new DatabaseError(error.message);
    }
  },
  storage: {
    signUpload: async (key, type, size) => ({
      ...newLink(300, { method: 'PUT', key, type, size }),
      headers: { 'content-type': type, 'if-none-match': '*' },
    }),
    signDownload: async (key, fileName, inline) =>
      newLink(120, { method: 'GET', key, fileName, inline }),
    head: async (key) => {
      const file = files.get(key);
      return file ? { ...file } : null;
    },
    readStart: async (key, length) =>
      files.has(key) ? readFileSync(onDisk(key)).subarray(0, length) : Buffer.alloc(0),
    remove: async (keys) =>
      keys.forEach((key) => {
        files.delete(key);
        rmSync(onDisk(key), { force: true });
      }),
  },
};
/** Behaves like a signed R2 link: fixed method, type and size, expiry, and no replacing. */
function storage(request, id, bytes) {
  const link = links.get(id);
  if (!link || link.expires < Date.now() || link.method !== request.method) return [403];
  if (link.method === 'PUT') {
    if (request.headers['content-type'] !== link.type || bytes.length !== link.size) return [403];
    if (files.has(link.key)) return [412];
    store(link.key, bytes, link.type);
    return [200];
  }
  const file = files.get(link.key);
  if (!file) return [404];
  const disposition = `${link.inline ? 'inline' : 'attachment'}; filename="${link.fileName}"`;
  return [
    200,
    readFileSync(onDisk(link.key)),
    { 'content-type': file.type, 'content-disposition': disposition },
  ];
}

const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const userJson = (row) => ({
  id: row.id,
  aud: 'authenticated',
  role: 'authenticated',
  email: row.email,
  user_metadata: row.raw_user_meta_data,
  app_metadata: {},
  factors: factors.has(row.id) ? [factors.get(row.id)] : [],
  created_at: new Date(0).toISOString(),
});
const method = (kind) => ({ method: kind, timestamp: Math.floor(Date.now() / 1000) });
function newSession(row, aal = 'aal1', amr = [method('password')]) {
  const expires_at = Math.floor(Date.now() / 1000) + 3600;
  const access_token = `${encode({ alg: 'none', typ: 'JWT' })}.${encode({ sub: row.id, exp: expires_at, aal, amr, jti: randomUUID() })}.${randomBytes(16).toString('base64url')}`;
  const refresh_token = randomBytes(24).toString('base64url');
  sessions.set(access_token, { id: row.id, aal, amr });
  sessions.set(refresh_token, { id: row.id, aal, amr });
  return {
    access_token,
    refresh_token,
    expires_at,
    expires_in: 3600,
    token_type: 'bearer',
    user: userJson(row),
  };
}
const findUser = async (column, value) =>
  (await db.query(`select * from auth.users where ${column} = $1`, [value])).rows[0];
const fail = (status, error_code, msg) => ({ status, body: { code: status, error_code, msg } });

async function auth(verb, route, url, body, session) {
  const userId = session?.id;
  if (route === 'signup') {
    if (await findUser('email', body.email)) return fail(422, 'user_already_exists', 'Exists');
    if ((body.password ?? '').length < 8) return fail(422, 'weak_password', 'Too short');
    const { rows } = await db.query(
      `insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning *`,
      [body.email, JSON.stringify(body.data ?? {})],
    );
    setPassword(rows[0].id, body.password);
    return { body: newSession(rows[0]) }; // the real service sends a confirmation email instead
  }
  if (route === 'token') {
    if (url.searchParams.get('grant_type') === 'refresh_token') {
      const old = sessions.get(body.refresh_token);
      const row = old && (await findUser('id', old.id));
      if (!row) return fail(400, 'refresh_token_not_found', 'Unknown session');
      return { body: newSession(row, old.aal, old.amr) };
    }
    const row = await findUser('email', body.email);
    if (!row || !checkPassword(row.id, body.password ?? '')) {
      return fail(400, 'invalid_credentials', 'Invalid login credentials');
    }
    return { body: newSession(row) };
  }
  if (route === 'recover') {
    const row = await findUser('email', body.email);
    if (row) {
      const s = newSession(row);
      const hash = new URLSearchParams({
        access_token: s.access_token,
        refresh_token: s.refresh_token,
        expires_in: '3600',
        expires_at: String(s.expires_at),
        token_type: 'bearer',
        type: 'recovery',
      });
      console.log(
        `\nPassword reset link:\n${url.searchParams.get('redirect_to') ?? APP}#${hash}\n`,
      );
    }
    return { body: {} };
  }
  if (route === 'logout') return { status: 204 };
  if (route === 'user' && userId) {
    if (verb === 'PUT' && body.password) {
      if (body.password.length < 8) return fail(422, 'weak_password', 'Too short');
      setPassword(userId, body.password);
    }
    return { body: userJson(await findUser('id', userId)) };
  }
  const [area, factorId, step] = route.split('/');
  if (area === 'factors' && userId) {
    if (verb === 'DELETE') {
      if (factors.get(userId)?.id === factorId) factors.delete(userId);
      return { body: { id: factorId } };
    }
    if (!factorId) {
      const factor = { id: randomUUID(), factor_type: 'totp', status: 'unverified' };
      factors.set(userId, { ...factor, friendly_name: body.friendly_name });
      const qr_code =
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 90"><text x="4" y="50" font-size="16">Use 000000</text></svg>';
      return { body: { ...factor, type: 'totp', totp: { qr_code, secret: 'LOCALTEST', uri: '' } } };
    }
    if (step === 'challenge') return { body: { id: randomUUID(), type: 'totp', expires_at: 0 } };
    const factor = factors.get(userId);
    if (step === 'verify' && factor?.id === factorId) {
      if (body.code !== LOCAL_CODE) return fail(422, 'mfa_verification_failed', 'Wrong code');
      factor.status = 'verified';
      return {
        body: newSession(await findUser('id', userId), 'aal2', [...session.amr, method('totp')]),
      };
    }
  }
  return fail(userId ? 404 : 401, 'no_authorization', 'Not available');
}

const name = (text) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(text)) throw new Error(`Unsupported name: ${text}`);
  return `"${text}"`;
};
/** The small part of the Supabase data API the app uses: rpc, select, eq, order and update. */
async function rest(method, route, url, body, session) {
  const userId = session?.id;
  const params = [];
  const bind = (value) => `$${params.push(isJson(value) ? JSON.stringify(value) : value)}`;
  let sql;
  let single = false;
  let changes = method === 'PATCH';
  if (route.startsWith('rpc/')) {
    const args = Object.entries(body ?? {}).map(([key, value]) => `${name(key)} => ${bind(value)}`);
    const fn = route.slice(4);
    const { rows } = await db.query(
      `select proretset, provolatile from pg_proc where proname = $1`,
      [fn],
    );
    single = rows[0]?.proretset === false;
    changes = rows[0]?.provolatile === 'v';
    sql = `select * from public.${name(fn)}(${args.join(', ')})${single ? ' as result' : ''}`;
  } else {
    const where = [];
    let order = '';
    for (const [key, value] of url.searchParams) {
      if (key === 'select' || key === 'columns') continue;
      if (key === 'order') {
        order = ` order by ${value
          .split(',')
          .map((part) => name(part.split('.')[0]))
          .join(', ')}`;
      } else if (value.startsWith('eq.')) where.push(`${name(key)} = ${bind(value.slice(3))}`);
      else throw new Error(`Unsupported filter: ${key}=${value}`);
    }
    const filter = where.length ? ` where ${where.join(' and ')}` : '';
    if (method === 'GET') {
      const columns = (url.searchParams.get('select') ?? '*')
        .split(',')
        .map((column) => (column === '*' ? '*' : name(column.trim())));
      sql = `select ${columns.join(', ')} from public.${name(route)}${filter}${order}`;
    } else if (method === 'PATCH' && filter) {
      const set = Object.entries(body).map(([key, value]) => `${name(key)} = ${bind(value)}`);
      sql = `update public.${name(route)} set ${set.join(', ')}${filter}`;
    } else throw new Error(`Unsupported request: ${method} ${route}`);
  }
  try {
    const { rows } = await db.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId ?? '']);
      const claims = session ? JSON.stringify({ aal: session.aal, amr: session.amr }) : '';
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [claims]);
      await tx.exec(`set local role ${userId ? 'authenticated' : 'anon'}`);
      // The real data API does this for every request; here only where it counts something.
      if (changes) {
        await tx.query(`select set_config('request.method', $1, true)`, [method]);
        await tx.query('select public.check_request()');
      }
      return tx.query(sql, params);
    });
    if (method === 'PATCH') return { status: 204 };
    return { body: single ? (rows[0]?.result ?? null) : rows };
  } catch (error) {
    return {
      status: { 42501: 403, PT429: 429 }[error.code] ?? 400,
      body: { code: error.code, message: error.message, details: null, hint: null },
    };
  }
}

start(async (request, response) => {
  const url = new URL(request.url, `http://localhost:${PORT}`);
  const headers = {
    'access-control-allow-origin': APP,
    'access-control-allow-headers': request.headers['access-control-request-headers'] ?? '*',
    'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'content-type': 'application/json',
  };
  if (request.method === 'OPTIONS') return response.writeHead(204, headers).end();
  try {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const bytes = Buffer.concat(chunks);
    if (url.pathname.startsWith('/files/')) {
      const answer = await handle(
        new Request(new URL(url.pathname.slice('/files'.length), url), {
          method: request.method,
          headers: request.headers,
          body: bytes.length > 0 ? bytes : undefined,
        }),
        fileService,
      );
      const reply = await answer.text();
      if (answer.status >= 400)
        console.log(`${answer.status} ${request.method} ${url.pathname}: ${reply}`);
      response.writeHead(answer.status, Object.fromEntries(answer.headers));
      return response.end(reply);
    }
    if (url.pathname.startsWith('/storage/')) {
      const [status, content, extra] = storage(request, url.pathname.split('/')[2], bytes);
      return response.writeHead(status, { ...headers, ...extra }).end(content);
    }
    const text = bytes.toString('utf8');
    const body = text ? JSON.parse(text) : {};
    const token = (request.headers.authorization ?? '').replace('Bearer ', '');
    const session = sessions.get(token);
    const [, area, , ...rest_] = url.pathname.split('/');
    const handler = area === 'auth' ? auth : rest;
    // Like the real service: a sign-in it does not know is refused, not treated as a visitor.
    if (area !== 'auth' && !session && token.split('.').length === 3) {
      response.writeHead(401, headers);
      return response.end(JSON.stringify({ code: 'PGRST301', message: 'Unknown sign-in' }));
    }
    const result = await handler(request.method, rest_.join('/'), url, body, session);
    if (result.status >= 400) {
      console.log(
        `${result.status} ${request.method} ${url.pathname}: ${result.body?.message ?? result.body?.msg}`,
      );
    }
    response.writeHead(result.status ?? 200, headers);
    response.end(result.status === 204 ? undefined : JSON.stringify(result.body ?? null));
  } catch (error) {
    console.error(error);
    response.writeHead(500, headers).end(JSON.stringify({ message: error.message }));
  } finally {
    saveState();
  }
});
console.log(`Development backend on http://localhost:${PORT} (data is kept in ${folder})`);
