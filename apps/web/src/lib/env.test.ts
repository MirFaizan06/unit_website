import { describe, expect, it } from 'vitest';
import { parseEnv } from './env';

describe('parseEnv', () => {
  it('accepts an empty setup so the shell runs before Supabase exists', () => {
    expect(parseEnv({ VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '' }).VITE_APP_URL).toBe(
      'http://localhost:5173',
    );
  });

  it('rejects half of the Supabase settings', () => {
    expect(() => parseEnv({ VITE_SUPABASE_URL: 'https://x.supabase.co' })).toThrow(/together/);
  });

  it('rejects malformed URLs', () => {
    expect(() => parseEnv({ VITE_R2_WORKER_BASE_URL: 'nope' })).toThrow(/VITE_R2_WORKER_BASE_URL/);
  });

  it('rejects secrets exposed through the VITE_ prefix without printing their value', () => {
    const run = () => parseEnv({ VITE_SUPABASE_SERVICE_ROLE_KEY: 'hidden-value' });
    expect(run).toThrow(/VITE_SUPABASE_SERVICE_ROLE_KEY/);
    expect(run).not.toThrow(/hidden-value/);
  });
});
