import { createClient } from '@supabase/supabase-js';
import { parseEnv } from './env';

const env = parseEnv(import.meta.env);

/** Says so when the database refuses a request, so a sign-in that has ended can be noticed. */
const watchedFetch: typeof fetch = async (input, init) => {
  const response = await fetch(input, init);
  if ((response.status === 401 || response.status === 403) && response.url.includes('/rest/v1/')) {
    window.dispatchEvent(new Event('arp:refused'));
  }
  return response;
};

/** Null until the Supabase settings are filled in. Pages then say accounts are not connected. */
export const supabase =
  env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY
    ? createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, {
        global: { fetch: watchedFetch },
      })
    : null;

/** Where uploads and downloads are arranged. Missing until the file service is deployed. */
export const fileServiceUrl = env.VITE_R2_WORKER_BASE_URL;

export function requireSupabase() {
  if (!supabase) throw new Error('NOT_CONNECTED');
  return supabase;
}
