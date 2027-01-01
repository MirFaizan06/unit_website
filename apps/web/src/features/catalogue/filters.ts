import { materialTypes, type MaterialType } from './api';

/** Filters live in the address, so a filtered list can be shared, reloaded and gone back to. */
export type Filters = {
  q: string;
  university: string | null;
  college: string | null;
  subject: string | null;
  semester: number | null;
  type: MaterialType | null;
  year: number | null;
};

export const noFilters: Filters = {
  q: '',
  university: null,
  college: null,
  subject: null,
  semester: null,
  type: null,
  year: null,
};

export const FIRST_YEAR = 1950;
export const MIN_SEARCH = 2;

const slug = (value: string | null) =>
  value && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value) ? value : null;
const whole = (value: string | null, min: number, max: number) => {
  const number = value && /^\d{1,4}$/.test(value) ? Number(value) : NaN;
  return number >= min && number <= max ? number : null;
};

/** Anything unexpected in the address is ignored instead of breaking the page. */
export function readFilters(params: URLSearchParams): Filters {
  const type = params.get('type');
  return {
    q: (params.get('q') ?? '').trim().slice(0, 100),
    university: slug(params.get('university')),
    college: slug(params.get('college')),
    subject: slug(params.get('subject')),
    semester: whole(params.get('semester'), 1, 10),
    type: materialTypes.find((item) => item === type) ?? null,
    year: whole(params.get('year'), FIRST_YEAR, 2100),
  };
}

export function writeFilters(filters: Filters): URLSearchParams {
  return new URLSearchParams(
    Object.entries(filters).flatMap(([name, value]) =>
      value === null || value === '' ? [] : [[name, String(value)]],
    ),
  );
}

/** The search text is not counted: it has its own box. */
export const countFilters = (filters: Filters) =>
  Object.entries(filters).filter(([name, value]) => name !== 'q' && value !== null).length;
