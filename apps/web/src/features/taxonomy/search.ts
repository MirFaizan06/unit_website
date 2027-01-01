const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** The official list mixes short and full forms, so either one finds a college. */
const shortForms: [RegExp, string][] = [
  [/\bgcw\b/, 'government college for women'],
  [/\bgdc\b/, 'government degree college'],
  [/\bgmc\b/, 'government medical college'],
  [/government college for women/, 'gcw'],
  [/government degree college/, 'gdc'],
  [/government medical college/, 'gmc'],
];

export function matchesSearch(name: string, search: string): boolean {
  const base = normalize(name);
  const extra = shortForms.filter(([form]) => form.test(base)).map(([, other]) => other);
  const haystack = [base, ...extra].join(' ');
  return normalize(search)
    .split(' ')
    .every((word) => haystack.includes(word));
}
