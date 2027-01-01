import type { z } from 'zod';
import { requireSupabase } from './supabase';

/** Calls a database function and checks the shape of what comes back. */
export async function rpc<T>(name: string, args: Record<string, unknown>, schema: z.ZodType<T>) {
  const { data, error } = await requireSupabase().rpc(name, args);
  if (error) throw error;
  return schema.parse(data);
}
