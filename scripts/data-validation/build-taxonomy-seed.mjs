// Turns data/jk-academic-2026 into supabase/seed.sql and docs/DATA_REPORT.md.
// Run: npm run data:build. Problems are reported and skipped, never guessed.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = (relative) => fileURLToPath(new URL(`../../${relative}`, import.meta.url));
const read = (name) => JSON.parse(readFileSync(path(`data/jk-academic-2026/${name}.json`), 'utf8'));

const { universities } = read('universities');
const { institutions } = read('institutions');
const { relationships } = read('affiliations');
const { streams } = read('streams');
const { subjects } = read('subjects');
const { offerings } = read('programme_offerings');

const clean = (text) => text.normalize('NFC').replace(/\s+/g, ' ').trim();
const key = (text) => clean(text).toLowerCase();
const slugify = (text) =>
  key(text)
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
const sql = (value) => {
  if (value === null || value === undefined || value === '') return 'null';
  if (typeof value === 'boolean' || typeof value === 'number') return String(value);
  if (Array.isArray(value)) {
    return value.length ? `array[${value.map(sql).join(', ')}]::text[]` : `'{}'::text[]`;
  }
  return `'${String(value).replaceAll("'", "''")}'`;
};
const values = (rows) => rows.map((row) => `  (${row.map(sql).join(', ')})`).join(',\n');

const report = { merged: [], skipped: [] };

// Colleges: merge rows with the same id or the same name. Rows that relationships
// point at win, so links are not lost.
const linkedIds = new Set(relationships.map((row) => row.institution_id));
const universityNames = new Set(universities.map((row) => key(row.name)));
const colleges = new Map();
const canonicalId = new Map();
for (const row of [...institutions].sort(
  (a, b) => Number(linkedIds.has(b.id)) - Number(linkedIds.has(a.id)),
)) {
  if (universityNames.has(key(row.name))) {
    report.skipped.push(`${row.name} (${row.id}): already listed as a university`);
    continue;
  }
  const existing = colleges.get(key(row.name));
  if (existing) {
    canonicalId.set(row.id, existing.id);
    report.merged.push(`${row.name}: ${row.id} into ${existing.id}`);
    if (existing.autonomous === null) existing.autonomous = autonomy(row);
    continue;
  }
  canonicalId.set(row.id, row.id);
  colleges.set(key(row.name), {
    id: row.id,
    name: clean(row.name),
    kind: row.institution_type,
    region: row.region,
    district: row.district,
    autonomous: autonomy(row),
  });
}
function autonomy(row) {
  return /^(autonomous_confirmed|UGC_autonomy)/.test(row.autonomous_status) ? true : null;
}

const slugs = new Set();
const uniqueSlug = (name, id) => {
  const base = slugify(name);
  const slug = slugs.has(base) ? slugify(`${name} ${id}`) : base;
  slugs.add(slug);
  return slug;
};
const collegeRows = [...colleges.values()]
  .sort((a, b) => (a.id < b.id ? -1 : 1))
  .map((c) => [c.id, c.name, uniqueSlug(c.name, c.id), c.kind, c.region, c.district, c.autonomous]);

const universityIds = new Set(universities.map((row) => row.id));
const mappingRows = [];
for (const row of relationships) {
  const collegeId = canonicalId.get(row.institution_id);
  if (!collegeId || !universityIds.has(row.university_id)) {
    report.skipped.push(
      `Link ${row.id}: ${row.institution_id} to ${row.university_id} points at a record that is not in the data`,
    );
    continue;
  }
  mappingRows.push([
    row.id,
    collegeId,
    row.university_id,
    row.relationship_type,
    row.valid_from,
    row.valid_to,
    row.relationship_type !== 'legacy_cohort_affiliation',
    clean([row.status, row.notes].filter(Boolean).join('. ')),
  ]);
}

// Subjects: one row per name, linked to every stream it appears under.
const subjectRows = new Map();
const subjectStreams = [];
for (const row of subjects) {
  if (!subjectRows.has(key(row.name))) subjectRows.set(key(row.name), [row.id, clean(row.name)]);
  else report.merged.push(`${row.name}: subject listed under more than one stream`);
  subjectStreams.push([subjectRows.get(key(row.name))[0], row.stream_id]);
}

// The data has only "Engineering". These are the eight BTech branches of NIT Srinagar
// (nitsri.ac.in, 26 Dec 2026). Other colleges may offer more.
streams.push({ id: 'stream-engineering', name: 'Engineering' });
for (const [id, name] of [
  ['subj-civil-engineering', 'Civil Engineering'],
  ['subj-mechanical-engineering', 'Mechanical Engineering'],
  ['subj-electrical-engineering', 'Electrical Engineering'],
  ['subj-electronics-and-communication-engineering', 'Electronics and Communication Engineering'],
  ['subj-computer-science-and-engineering', 'Computer Science and Engineering'],
  ['subj-chemical-engineering', 'Chemical Engineering'],
  ['subj-metallurgical-and-materials-engineering', 'Metallurgical and Materials Engineering'],
]) {
  if (subjectRows.has(key(name))) throw new Error(`${name} is now in the data: remove it here`);
  subjectRows.set(key(name), [id, name]);
  subjectStreams.push([id, 'stream-engineering']);
}
for (const id of ['subj-information-technology', 'subj-engineering']) {
  subjectStreams.push([id, 'stream-engineering']);
}

const programmeRows = [];
for (const row of offerings) {
  if (!universityIds.has(row.institution_id)) {
    report.skipped.push(`Programme ${row.id}: ${row.institution_id} is not a listed university`);
    continue;
  }
  programmeRows.push([
    row.id,
    clean(row.programme_name),
    row.level,
    row.institution_id,
    row.duration_years ? row.duration_years * 2 : null,
  ]);
}

// The general degrees the owner listed: source id, name, level, the one major if it is fixed, and
// otherwise the areas its majors come from. BCA is the owner's word. BCom and BBA are read from
// Kashmir University's 2022 admission notification, which offers them without separate majors.
// To change one, edit its line and run npm run data:build.
const [ug, pg] = ['undergraduate', 'postgraduate'];
const [arts, science] = [['stream-arts-humanities', 'stream-social-sciences'], ['stream-science']];
const degrees = [
  ['degree-ba', 'BA', ug, null, arts],
  ['degree-bba', 'BBA', ug, 'subj-business-administration', []],
  ['degree-bca', 'BCA', ug, 'subj-computer-applications', []],
  ['degree-bcom', 'BCom', ug, 'subj-commerce', []],
  ['degree-bsc', 'BSc', ug, null, science],
  ['degree-btech', 'BTech', ug, null, ['stream-engineering']],
  ['degree-ma', 'MA', pg, null, arts],
  ['degree-mba', 'MBA', pg, 'subj-business-administration', []],
  ['degree-mca', 'MCA', pg, 'subj-computer-applications', []],
  ['degree-mcom', 'MCom', pg, 'subj-commerce', []],
  ['degree-msc', 'MSc', pg, null, science],
  ['degree-mtech', 'MTech', pg, null, ['stream-engineering']],
];

const upsert = (columns) => columns.map((c) => `${c} = excluded.${c}`).join(', ');
const output = `-- Generated by scripts/data-validation/build-taxonomy-seed.mjs. Do not edit by hand.
-- Source: data/jk-academic-2026, a research seed. Nothing here is marked verified.
begin;

insert into public.universities (source_id, name, slug, kind, city, region, website) values
${values(universities.map((u) => [u.id, clean(u.name), slugify(u.name), u.institution_type, u.city_or_locality, u.region, u.official_website]))}
on conflict (source_id) do update set ${upsert(['name', 'kind', 'city', 'region', 'website'])};

insert into public.colleges (source_id, name, slug, kind, region, district, is_autonomous) values
${values(collegeRows)}
on conflict (source_id) do update set ${upsert(['name', 'kind', 'region', 'district', 'is_autonomous'])};

insert into public.college_university_mappings
  (source_id, college_id, university_id, relationship, valid_from, valid_to, is_default, source_note)
select v.source_id, c.id, u.id, v.relationship, v.valid_from::date, v.valid_to::date, v.is_default, v.note
from (values
${values(mappingRows)}
) as v (source_id, college, university, relationship, valid_from, valid_to, is_default, note)
join public.colleges c on c.source_id = v.college
join public.universities u on u.source_id = v.university
on conflict (source_id) do update set ${upsert(['relationship', 'valid_from', 'valid_to', 'is_default', 'source_note'])};

insert into public.streams (source_id, name) values
${values(streams.map((s) => [s.id, clean(s.name)]))}
on conflict (source_id) do update set name = excluded.name;

insert into public.subjects (source_id, name) values
${values([...subjectRows.values()])}
on conflict (source_id) do update set name = excluded.name;

insert into public.subject_streams (subject_id, stream_id)
select s.id, t.id from (values
${values(subjectStreams)}
) as v (subject, stream)
join public.subjects s on s.source_id = v.subject
join public.streams t on t.source_id = v.stream
on conflict do nothing;

insert into public.programmes (source_id, name, level, university_id, semester_count)
select v.source_id, v.name, v.level, u.id, v.semesters::smallint from (values
${values(programmeRows)}
) as v (source_id, name, level, university, semesters)
join public.universities u on u.source_id = v.university
on conflict (source_id) do update set ${upsert(['name', 'level', 'semester_count'])};

insert into public.programmes (source_id, name, level, major_subject_id)
select v.source_id, v.name, v.level, s.id from (values
${values(degrees.map(([id, name, level, major]) => [id, name, level, major]))}
) as v (source_id, name, level, major)
left join public.subjects s on s.source_id = v.major
on conflict (source_id) do update set ${upsert(['name', 'level', 'major_subject_id'])};

insert into public.programme_streams (programme_id, stream_id)
select p.id, t.id from (values
${values(degrees.flatMap(([id, , , , areas]) => areas.map((area) => [id, area])))}
) as v (programme, stream)
join public.programmes p on p.source_id = v.programme
join public.streams t on t.source_id = v.stream
on conflict do nothing;

commit;
`;
writeFileSync(path('supabase/seed.sql'), output);

const linked = new Set(mappingRows.map((row) => row[1]));
const list = (items) => items.map((item) => `- ${item}`).join('\n');
writeFileSync(
  path('docs/DATA_REPORT.md'),
  `# College data report

Generated from \`data/jk-academic-2026\` by \`npm run data:build\`.

| Imported | Count |
|---|---|
| Universities | ${universities.length} |
| Colleges | ${collegeRows.length} |
| Colleges with a known university | ${linked.size} |
| Colleges with no known university | ${collegeRows.length - linked.size} |
| College-university links | ${mappingRows.length} |
| Streams | ${streams.length} |
| Subjects | ${subjectRows.size} |
| Programmes | ${programmeRows.length} |

## Merged duplicates

${list(report.merged)}

## Not imported

${list(report.skipped)}

## Missing from the data

- Districts: ${collegeRows.filter((row) => !row[5]).length} of ${collegeRows.length} colleges have none.
- Which subjects each college teaches. The subject list is regional.
- VAC, MD, AEC, SKILL, minor and CT options for each semester.
- Private affiliated colleges are not fully listed.
`,
);
console.log(
  `${universities.length} universities, ${collegeRows.length} colleges, ${mappingRows.length} links, ${subjectRows.size} subjects, ${programmeRows.length} programmes`,
);
console.log([...report.merged, ...report.skipped].join('\n'));
