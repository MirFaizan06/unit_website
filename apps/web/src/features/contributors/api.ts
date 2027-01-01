import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { rpc } from '@/lib/rpc';

const contributor = z.object({
  /** Present only when this viewer may open the profile. */
  id: z.string().nullable(),
  name: z.string(),
  account_type: z.enum(['student', 'teacher', 'institution']),
  is_verified: z.boolean(),
  published: z.number(),
  downloads: z.number(),
  subjects: z.array(z.string()),
});
export type Contributor = z.infer<typeof contributor>;

const contributors = z.object({
  total: z.number(),
  published: z.number(),
  downloads: z.number(),
  people: z.array(contributor),
});

/** `viewer` is part of the key, because members get links to profiles and visitors do not. */
export const useContributors = (viewer: string | null, enabled = true) =>
  useQuery({
    queryKey: ['contributors', viewer],
    enabled,
    queryFn: () => rpc('contributors', {}, contributors),
  });
