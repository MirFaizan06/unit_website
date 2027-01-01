import { parseEnv } from '@/lib/env';

/** The day the present privacy, terms and guidelines texts came into effect. Change it
 * whenever `features/legal/texts.ts` changes in meaning. */
export const legalSince = '2027-01-01';

const env = parseEnv(import.meta.env);
/** Both are shown on those pages. India's IT Rules ask for the name of a person as well. */
export const contactEmail = env.VITE_CONTACT_EMAIL;
export const grievanceOfficer = env.VITE_GRIEVANCE_OFFICER;
