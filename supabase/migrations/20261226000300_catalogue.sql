-- Phase 3: published material, search and filters.

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

-- Stable, readable addresses for filters: ?subject=political-science
alter table public.subjects add column slug text generated always as (
  btrim(regexp_replace(lower(name), '[^a-z0-9]+', '-', 'g'), '-')) stored unique;

create table public.materials (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (char_length(btrim(title)) between 3 and 200),
  description text check (char_length(description) <= 1000),
  material_type text not null
    check (material_type in ('pyq', 'notes', 'model_paper', 'mock_test')),
  university_id uuid not null references public.universities (id),
  -- Null when the material is for the whole university.
  college_id uuid references public.colleges (id),
  subject_id uuid not null references public.subjects (id),
  programme_id uuid references public.programmes (id),
  semester smallint not null check (semester between 1 and 10),
  exam_year smallint check (exam_year between 1950 and 2100),
  exam_session text check (char_length(exam_session) <= 60),
  course_type text check (course_type in ('MINOR', 'VAC', 'MD', 'AEC', 'SKILL', 'CT')),
  paper_code text check (char_length(paper_code) <= 40),
  language_code text check (language_code ~ '^[a-z]{2,3}$'),
  provenance_status text not null default 'unverified'
    check (provenance_status in ('unverified', 'source_checked', 'team_created')),
  provenance_note text check (char_length(provenance_note) <= 500),
  uploader_id uuid references public.profiles (id) on delete set null,
  uploader_display text not null,
  object_key text not null,
  thumbnail_object_key text,
  mime_type text not null,
  file_size_bytes bigint not null check (file_size_bytes > 0),
  file_sha256 text,
  page_count integer check (page_count > 0),
  status text not null default 'pending_review' check (status in (
    'draft', 'pending_review', 'published', 'rejected', 'hidden', 'removed')),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  review_note text,
  published_at timestamptz,
  like_count bigint not null default 0,
  share_count bigint not null default 0,
  download_count bigint not null default 0,
  search_text text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'published' or published_at is not null),
  -- Practice papers are always the team's own, so they can never pass as past papers.
  constraint practice_is_team_made check (
    (material_type in ('model_paper', 'mock_test')) = (provenance_status = 'team_created'))
);

create index materials_latest on public.materials (published_at desc, id desc)
  where status = 'published';
create index materials_place on public.materials
  (university_id, college_id, subject_id, semester, material_type) where status = 'published';
create index materials_subject on public.materials (subject_id, semester, exam_year)
  where status = 'published';
create index materials_uploader on public.materials (uploader_id, created_at desc);
create index materials_search on public.materials
  using gin (search_text extensions.gin_trgm_ops);

create trigger touch before update on public.materials
  for each row execute function private.set_updated_at();

-- One searchable line per material, so words can match across title, subject, college
-- and semester. College short forms are spelled out, and the other way round.
create function private.set_material_search_text() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_college text;
begin
  select lower(concat_ws(' ', name, array_to_string(aliases, ' '))) into v_college
  from public.colleges where id = new.college_id;
  new.search_text := lower(concat_ws(' ',
    new.title,
    (select concat_ws(' ', name, subject_code) from public.subjects where id = new.subject_id),
    v_college,
    case when v_college ~ '\mgcw\M' then 'government college for women' end,
    case when v_college ~ '\mgdc\M' then 'government degree college' end,
    case when v_college ~ '\mgmc\M' then 'government medical college' end,
    case when v_college ~ 'government college for women' then 'gcw' end,
    case when v_college ~ 'government degree college' then 'gdc' end,
    case when v_college ~ 'government medical college' then 'gmc' end,
    (select name from public.universities where id = new.university_id),
    (select name from public.programmes where id = new.programme_id),
    'semester ' || new.semester, 'sem ' || new.semester,
    new.exam_year, new.exam_session, new.paper_code,
    case new.material_type
      when 'pyq' then 'pyq previous year past question paper'
      when 'notes' then 'notes'
      when 'model_paper' then 'model paper practice'
      else 'mock test practice' end));
  return new;
end $$;
create trigger search_text before insert or update on public.materials
  for each row execute function private.set_material_search_text();

alter table public.materials enable row level security;
create policy read_published on public.materials for select
  using (status = 'published');
create policy read_own_or_admin on public.materials for select to authenticated
  using (uploader_id = (select auth.uid()) or (select private.is_admin()));

revoke all on public.materials from anon, authenticated;
-- Storage keys, file hashes, reviewer and uploader ids are left out on purpose.
grant select (id, slug, title, description, material_type, university_id, college_id, subject_id,
  programme_id, semester, exam_year, exam_session, course_type, paper_code, language_code,
  provenance_status, uploader_display, mime_type, file_size_bytes, page_count, status,
  published_at, like_count, share_count, download_count, search_text)
  on public.materials to anon, authenticated;
-- Policies may use uploader_id without the browser being able to select it.

-- One page of published material, newest first. The last row's cursor_at and id
-- ask for the next page, so new uploads never shift or repeat rows.
create function public.search_materials(
  p_query text default null,
  p_university text default null,
  p_college text default null,
  p_subject text default null,
  p_semester int default null,
  p_type text default null,
  p_year int default null,
  p_after_at timestamptz default null,
  p_after_id uuid default null,
  p_limit int default 20
) returns table (
  id uuid, slug text, title text, material_type text, semester smallint, exam_year smallint,
  exam_session text, subject_name text, college_name text, university_name text,
  uploader_display text, download_count bigint, cursor_at text)
language sql stable set search_path = '' as $$
  select m.id, m.slug, m.title, m.material_type, m.semester, m.exam_year, m.exam_session,
    s.name, c.name, u.name, m.uploader_display, m.download_count, m.published_at::text
  from public.materials m
  join public.subjects s on s.id = m.subject_id
  join public.universities u on u.id = m.university_id
  left join public.colleges c on c.id = m.college_id
  where m.status = 'published'
    and (p_university is null or u.slug = p_university)
    and (p_college is null or c.slug = p_college)
    and (p_subject is null or s.slug = p_subject)
    and (p_semester is null or m.semester = p_semester)
    and (p_type is null or m.material_type = p_type)
    and (p_year is null or m.exam_year = p_year)
    and (p_after_at is null or (m.published_at, m.id) < (p_after_at, p_after_id))
    -- Every word must appear. LIKE wildcards typed by the person are escaped.
    and not exists (
      select 1 from regexp_split_to_table(
        lower(btrim(left(coalesce(p_query, ''), 100))), '\s+') as word
      where word <> '' and m.search_text not like
        '%' || replace(replace(replace(word, '\', '\\'), '%', '\%'), '_', '\_') || '%')
  order by m.published_at desc, m.id desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

create function public.material_by_slug(p_slug text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', m.id, 'slug', m.slug, 'title', m.title, 'description', m.description,
    'material_type', m.material_type, 'semester', m.semester, 'exam_year', m.exam_year,
    'exam_session', m.exam_session, 'course_type', m.course_type, 'paper_code', m.paper_code,
    'language_code', m.language_code, 'provenance_status', m.provenance_status,
    'uploader_display', m.uploader_display, 'file_size_bytes', m.file_size_bytes,
    'page_count', m.page_count, 'published_at', m.published_at,
    'download_count', m.download_count,
    'subject_name', s.name, 'subject_slug', s.slug,
    'college_name', c.name, 'college_slug', c.slug,
    'university_name', u.name, 'university_slug', u.slug)
  from public.materials m
  join public.subjects s on s.id = m.subject_id
  join public.universities u on u.id = m.university_id
  left join public.colleges c on c.id = m.college_id
  where m.slug = p_slug and m.status = 'published';
$$;

-- Adds the slug the filters use. With no university, every college is returned as 'other'.
drop function public.colleges_for_university(uuid);
create function public.colleges_for_university(p_university_id uuid default null)
returns table (id uuid, name text, slug text, region text, link text)
language sql stable set search_path = '' as $$
  select c.id, c.name, c.slug, c.region,
    case
      when bool_or(m.relationship <> 'legacy_cohort_affiliation') then 'linked'
      when bool_or(m.relationship = 'legacy_cohort_affiliation') then 'legacy'
      else 'other'
    end as link
  from public.colleges c
  left join public.college_university_mappings m
    on m.college_id = c.id
    and m.university_id = p_university_id
    and (m.valid_from is null or m.valid_from <= current_date)
    and (m.valid_to is null or m.valid_to >= current_date)
  where c.status = 'active'
  group by c.id
  order by case
      when bool_or(m.relationship <> 'legacy_cohort_affiliation') then 0
      when bool_or(m.relationship = 'legacy_cohort_affiliation') then 1
      else 2
    end, c.name;
$$;

revoke execute on all functions in schema private from public;
revoke execute on function public.search_materials, public.material_by_slug,
  public.colleges_for_university from public;
grant execute on function public.search_materials, public.material_by_slug,
  public.colleges_for_university to anon, authenticated;
