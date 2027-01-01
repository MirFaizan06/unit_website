-- Phase 1: identity, academic taxonomy and access rules.
-- Rule of thumb: every table starts closed. Browser roles get only the grants listed at the end.

create schema if not exists private;
revoke all on schema private from public;

create function private.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Taxonomy ------------------------------------------------------------------

create table public.universities (
  id uuid primary key default gen_random_uuid(),
  source_id text unique,
  name text not null check (char_length(btrim(name)) between 2 and 200),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  kind text,
  city text,
  region text,
  website text,
  status text not null default 'active' check (status in ('active', 'inactive')),
  verification text not null default 'unverified' check (verification in ('unverified', 'verified')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.colleges (
  id uuid primary key default gen_random_uuid(),
  source_id text unique,
  name text not null check (char_length(btrim(name)) between 2 and 200),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  aliases text[] not null default '{}',
  kind text,
  region text,
  district text,
  is_autonomous boolean, -- null means not known
  status text not null default 'active' check (status in ('active', 'inactive')),
  verification text not null default 'unverified' check (verification in ('unverified', 'verified')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Many-to-many and dated, because colleges move between universities and older
-- cohorts keep their previous one.
create table public.college_university_mappings (
  id uuid primary key default gen_random_uuid(),
  source_id text unique,
  college_id uuid not null references public.colleges (id),
  university_id uuid not null references public.universities (id),
  relationship text not null check (relationship in (
    'affiliated_college', 'constituent_college', 'autonomous_college_affiliated_to',
    'university_campus', 'recognized_centre', 'legacy_cohort_affiliation')),
  valid_from date,
  valid_to date,
  is_default boolean not null default false,
  source_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (college_id, university_id, relationship),
  check (valid_to is null or valid_from is null or valid_to >= valid_from),
  check (not (is_default and relationship = 'legacy_cohort_affiliation'))
);
create unique index one_open_default_per_college
  on public.college_university_mappings (college_id) where is_default and valid_to is null;
create index on public.college_university_mappings (university_id);

create table public.streams (
  id uuid primary key default gen_random_uuid(),
  source_id text unique,
  name text not null unique,
  status text not null default 'active' check (status in ('active', 'inactive'))
);

create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  source_id text unique,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  normalized_name text generated always as (lower(btrim(name))) stored unique,
  subject_code text,
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.subject_streams (
  subject_id uuid not null references public.subjects (id),
  stream_id uuid not null references public.streams (id),
  primary key (subject_id, stream_id)
);

create table public.programmes (
  id uuid primary key default gen_random_uuid(),
  source_id text unique,
  name text not null,
  stream_label text,
  level text,
  university_id uuid references public.universities (id),
  semester_count smallint check (semester_count between 1 and 10),
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.college_programmes (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges (id),
  programme_id uuid not null references public.programmes (id),
  semester_min smallint not null default 1 check (semester_min between 1 and 10),
  semester_max smallint not null default 10 check (semester_max between 1 and 10),
  active boolean not null default true,
  unique (college_id, programme_id),
  check (semester_max >= semester_min)
);

create table public.programme_subject_options (
  id uuid primary key default gen_random_uuid(),
  programme_id uuid not null references public.programmes (id),
  semester smallint not null check (semester between 1 and 10),
  slot_code text not null check (slot_code in (
    'MINOR', 'VAC1', 'VAC2', 'MD', 'AEC', 'SKILL', 'MAJOR_CT1', 'MAJOR_CT2', 'MAJOR_CT3')),
  subject_id uuid not null references public.subjects (id),
  required boolean not null default true,
  active boolean not null default true,
  unique (programme_id, semester, slot_code, subject_id)
);

-- People --------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
  username text unique check (username ~ '^[a-z0-9_]{3,30}$'),
  avatar_object_key text,
  bio text check (char_length(bio) <= 500),
  -- null until the person picks Student or Teacher during onboarding
  account_type text check (account_type in ('student', 'teacher', 'admin')),
  account_status text not null default 'active'
    check (account_status in ('active', 'suspended', 'deleted')),
  is_verified boolean not null default false,
  is_public boolean not null default false,
  terms_version text,
  terms_accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.student_academic_profiles (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  university_id uuid references public.universities (id),
  college_id uuid references public.colleges (id),
  -- A college typed by the student because the list does not have it.
  college_other text check (char_length(btrim(college_other)) between 2 and 200),
  semester smallint check (semester between 1 and 10),
  programme_id uuid references public.programmes (id),
  minor_subject_id uuid references public.subjects (id),
  vac1_subject_id uuid references public.subjects (id),
  vac2_subject_id uuid references public.subjects (id),
  md_subject_id uuid references public.subjects (id),
  aec_subject_id uuid references public.subjects (id),
  skill_subject_id uuid references public.subjects (id),
  major_ct1_subject_id uuid references public.subjects (id),
  major_ct2_subject_id uuid references public.subjects (id),
  major_ct3_subject_id uuid references public.subjects (id),
  academic_year text,
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Both empty is allowed: some students study at the university itself.
  constraint one_college_source check (college_id is null or college_other is null),
  constraint slots_match_semester check (
    case
      when semester is null then true
      when semester <= 2 then
        num_nonnulls(major_ct1_subject_id, major_ct2_subject_id, major_ct3_subject_id) = 0
      when semester = 3 then
        num_nonnulls(vac1_subject_id, vac2_subject_id,
          major_ct1_subject_id, major_ct2_subject_id, major_ct3_subject_id) = 0
      else
        num_nonnulls(vac1_subject_id, vac2_subject_id,
          md_subject_id, aec_subject_id, skill_subject_id) = 0
    end)
);

create table public.teacher_profiles (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  activation_status text not null default 'pending_activation'
    check (activation_status in ('pending_activation', 'active', 'inactive', 'suspended')),
  verification_status text not null default 'not_verified'
    check (verification_status in ('not_verified', 'pending', 'verified', 'revoked')),
  activated_by uuid references public.profiles (id) on delete set null,
  activated_at timestamptz,
  verified_by uuid references public.profiles (id) on delete set null,
  verified_at timestamptz,
  professional_bio text check (char_length(professional_bio) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.teacher_subjects (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teacher_profiles (user_id) on delete cascade,
  university_id uuid not null references public.universities (id),
  college_id uuid references public.colleges (id),
  college_other text check (char_length(btrim(college_other)) between 2 and 200),
  subject_id uuid not null references public.subjects (id),
  unique nulls not distinct (teacher_id, university_id, college_id, college_other, subject_id),
  constraint one_college_source check (college_id is null or college_other is null)
);

-- Upload permission for promoted students. Teachers get theirs from activation.
create table public.user_capabilities (
  user_id uuid not null references public.profiles (id) on delete cascade,
  capability text not null check (capability in ('upload')),
  granted_by uuid references public.profiles (id) on delete set null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key (user_id, capability)
);

-- Trusted checks ------------------------------------------------------------
-- SECURITY DEFINER so policies can read profiles without recursing into its own policy.

create function private.is_active_user() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and account_status = 'active');
$$;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and account_status = 'active' and account_type = 'admin');
$$;

create function private.user_can_upload(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = p_user and p.account_status = 'active' and (
      p.account_type = 'admin'
      or (p.account_type = 'teacher' and exists (
        select 1 from public.teacher_profiles t
        where t.user_id = p.id and t.activation_status = 'active'))
      or (p.account_type = 'student' and exists (
        select 1 from public.user_capabilities c
        where c.user_id = p.id and c.capability = 'upload' and c.revoked_at is null))));
$$;

-- Creates the profile at signup. The name is the only thing taken from signup
-- data; roles sent by the browser are ignored.
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(
    nullif(left(btrim(new.raw_user_meta_data ->> 'display_name'), 80), ''), 'New member'));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

create trigger touch before update on public.universities
  for each row execute function private.set_updated_at();
create trigger touch before update on public.colleges
  for each row execute function private.set_updated_at();
create trigger touch before update on public.college_university_mappings
  for each row execute function private.set_updated_at();
create trigger touch before update on public.subjects
  for each row execute function private.set_updated_at();
create trigger touch before update on public.programmes
  for each row execute function private.set_updated_at();
create trigger touch before update on public.profiles
  for each row execute function private.set_updated_at();
create trigger touch before update on public.student_academic_profiles
  for each row execute function private.set_updated_at();
create trigger touch before update on public.teacher_profiles
  for each row execute function private.set_updated_at();

-- Linked dropdown -----------------------------------------------------------
-- Colleges known to belong to the university come first. The rest are still
-- returned, marked 'other', because most links are not confirmed yet.
create function public.colleges_for_university(p_university_id uuid)
returns table (id uuid, name text, region text, link text)
language sql stable set search_path = '' as $$
  select c.id, c.name, c.region,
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

-- Row level security --------------------------------------------------------

alter table public.universities enable row level security;
alter table public.colleges enable row level security;
alter table public.college_university_mappings enable row level security;
alter table public.streams enable row level security;
alter table public.subjects enable row level security;
alter table public.subject_streams enable row level security;
alter table public.programmes enable row level security;
alter table public.college_programmes enable row level security;
alter table public.programme_subject_options enable row level security;
alter table public.profiles enable row level security;
alter table public.student_academic_profiles enable row level security;
alter table public.teacher_profiles enable row level security;
alter table public.teacher_subjects enable row level security;
alter table public.user_capabilities enable row level security;

create policy read_active on public.universities for select
  using (status = 'active' or (select private.is_admin()));
create policy read_active on public.colleges for select
  using (status = 'active' or (select private.is_admin()));
create policy read_all on public.college_university_mappings for select using (true);
create policy read_active on public.streams for select
  using (status = 'active' or (select private.is_admin()));
create policy read_active on public.subjects for select
  using (status = 'active' or (select private.is_admin()));
create policy read_all on public.subject_streams for select using (true);
create policy read_active on public.programmes for select
  using (status = 'active' or (select private.is_admin()));
create policy read_active on public.college_programmes for select
  using (active or (select private.is_admin()));
create policy read_active on public.programme_subject_options for select
  using (active or (select private.is_admin()));

create policy read_own_public_or_admin on public.profiles for select
  using (id = (select auth.uid())
    or (is_public and account_status = 'active')
    or (select private.is_admin()));
create policy update_own on public.profiles for update to authenticated
  using (id = (select auth.uid()) and (select private.is_active_user()))
  with check (id = (select auth.uid()));

create policy read_own_or_admin on public.student_academic_profiles for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy read_own_or_admin on public.teacher_profiles for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy read_own_or_admin on public.teacher_subjects for select to authenticated
  using (teacher_id = (select auth.uid()) or (select private.is_admin()));
create policy read_own_or_admin on public.user_capabilities for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));

-- Grants --------------------------------------------------------------------
-- Supabase may grant browser roles everything on new objects, so remove that first.

revoke all on all tables in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

grant select on
  public.universities, public.colleges, public.college_university_mappings, public.streams,
  public.subjects, public.subject_streams, public.programmes, public.college_programmes,
  public.programme_subject_options
to anon, authenticated;

grant select (id, display_name, username, avatar_object_key, bio, account_type, is_verified)
  on public.profiles to anon;
grant select on public.profiles to authenticated;
-- Only these columns can be changed from the browser. Role, status and verification cannot.
grant update (display_name, username, bio, is_public) on public.profiles to authenticated;

grant select on public.student_academic_profiles, public.teacher_profiles,
  public.teacher_subjects, public.user_capabilities to authenticated;

grant usage on schema private to anon, authenticated;
grant execute on function private.is_admin(), private.is_active_user() to anon, authenticated;
grant execute on function public.colleges_for_university(uuid) to anon, authenticated;
