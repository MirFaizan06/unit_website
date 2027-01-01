import { createRemoteJWKSet, jwtVerify } from 'jose';
import { DatabaseError, handle, type Deps } from './app.ts';
import { createStorage } from './r2.ts';

type Env = {
  BUCKET: R2Bucket;
  REQUESTS: RateLimit;
  SUPABASE_URL: string;
  SUPABASE_SECRET_KEY: string;
  R2_ACCOUNT_ID: string;
  R2_BUCKET_NAME: string;
  R2_ACCESS_KEY_ID: string;
  R2_SECRET_ACCESS_KEY: string;
  APP_ALLOWED_ORIGINS: string;
};

let keys: ReturnType<typeof createRemoteJWKSet> | undefined;

function createDeps(env: Env): Deps {
  const issuer = `${env.SUPABASE_URL}/auth/v1`;
  // Kept between requests, so Supabase's public keys are not fetched every time.
  keys ??= createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`));
  const keySet = keys;
  return {
    allowedOrigins: env.APP_ALLOWED_ORIGINS.split(',').map((origin) => origin.trim()),
    async verifyToken(token) {
      try {
        const { payload } = await jwtVerify(token, keySet, {
          issuer,
          audience: 'authenticated',
          algorithms: ['ES256', 'RS256'],
        });
        return payload.sub ? { id: payload.sub, secondStep: payload['aal'] === 'aal2' } : null;
      } catch {
        return null;
      }
    },
    withinLimit: async (user) => (await env.REQUESTS.limit({ key: user })).success,
    async callDatabase(name, args) {
      const response = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers: { apikey: env.SUPABASE_SECRET_KEY, 'content-type': 'application/json' },
        body: JSON.stringify(args),
      });
      if (response.status === 204) return null;
      const body: unknown = await response.json();
      if (!response.ok) throw new DatabaseError((body as { message?: string }).message ?? '');
      return body;
    },
    storage: createStorage(env.BUCKET, {
      accountId: env.R2_ACCOUNT_ID,
      bucketName: env.R2_BUCKET_NAME,
      accessKeyId: env.R2_ACCESS_KEY_ID,
      secret: env.R2_SECRET_ACCESS_KEY,
    }),
  };
}

export default {
  fetch: (request, env) => handle(request, createDeps(env)),
} satisfies ExportedHandler<Env>;
