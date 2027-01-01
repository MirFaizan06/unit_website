-- Universities and colleges as members: the list on the home page, their own registration, and
-- uploads in the institution's name once an admin has checked who is asking. Institutions take the
-- place of teacher accounts, which are removed completely.

do $$
begin
  if exists (select 1 from public.profiles where account_type = 'teacher')
    or exists (select 1 from public.teacher_profiles) then
    raise exception 'There are teacher accounts. Decide what happens to them first.';
  end if;
end $$;

-- The home page list ---------------------------------------------------------------

alter table public.universities add column on_home boolean not null default true;
alter table public.colleges add column on_home boolean not null default true;
insert into public.platform_settings (key, value) values
  ('home_institutions', 'true'),
  -- Practice papers are always the team's own, so an institution cannot send those.
  ('institution_upload_types', '["pyq", "notes"]');

-- Registrations --------------------------------------------------------------------

alter table public.profiles drop constraint profiles_account_type_check;
alter table public.profiles add constraint profiles_account_type_check
  check (account_type in ('student', 'admin', 'institution'));
-- A verified institution goes by its full name, which can be longer than a person's.
alter table public.profiles drop constraint profiles_display_name_check;
alter table public.profiles add constraint profiles_display_name_check
  check (char_length(btrim(display_name)) between 1 and
    case when account_type = 'institution' then 200 else 80 end);

create table public.institution_profiles (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('university', 'college')),
  -- For a college: the university it belongs to. Typed names are for places not listed yet.
  university_id uuid references public.universities (id),
  university_other text check (char_length(btrim(university_other)) between 2 and 120),
  college_id uuid references public.colleges (id),
  college_other text check (char_length(btrim(college_other)) between 2 and 120),
  website text check (char_length(website) <= 200),
  contact_name text not null check (char_length(btrim(contact_name)) between 1 and 80),
  contact_role text not null check (char_length(btrim(contact_role)) between 2 and 80),
  message text check (char_length(message) <= 1000),
  status text not null default 'pending'
    check (status in ('pending', 'verified', 'rejected', 'revoked')),
  review_note text check (char_length(review_note) <= 500),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(university_id, university_other) = 1),
  check (num_nonnulls(college_id, college_other) = case kind when 'college' then 1 else 0 end),
  -- Uploads need places from the lists, so a typed name is added there before this.
  check (status <> 'verified' or (university_other is null and college_other is null))
);
-- One account speaks for one institution.
create unique index one_verified_university on public.institution_profiles (university_id)
  where status = 'verified' and kind = 'university';
create unique index one_verified_college on public.institution_profiles (college_id)
  where status = 'verified' and kind = 'college';
create index on public.institution_profiles (status, updated_at);
create trigger touch before update on public.institution_profiles
  for each row execute function private.set_updated_at();
alter table public.institution_profiles enable row level security;
revoke all on public.institution_profiles from anon, authenticated;

create function private.institution_name(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case i.kind when 'college' then coalesce(c.name, i.college_other)
    else coalesce(u.name, i.university_other) end
  from public.institution_profiles i
  left join public.universities u on u.id = i.university_id
  left join public.colleges c on c.id = i.college_id
  where i.user_id = p_user;
$$;

-- A verified institution is always shown under its name from the list. Until then the account
-- carries the name of the person who registered it, so nobody can pose as a university.
create function private.keep_institution_name() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.institution_profiles
    where user_id = new.id and status = 'verified') then
    new.display_name := private.institution_name(new.id);
  end if;
  return new;
end $$;
create trigger institution_name before update on public.profiles
  for each row when (new.account_type = 'institution')
  execute function private.keep_institution_name();

-- When an admin corrects a name on the list, the member and its material follow.
create function private.rename_institution() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set display_name = display_name where id in (
    select user_id from public.institution_profiles where status = 'verified'
      and case kind when 'college' then college_id else university_id end = new.id);
  update public.materials set uploader_display = new.name where uploader_id in (
    select user_id from public.institution_profiles where status = 'verified'
      and case kind when 'college' then college_id else university_id end = new.id);
  return null;
end $$;
create trigger rename_member after update of name on public.universities
  for each row when (old.name is distinct from new.name)
  execute function private.rename_institution();
create trigger rename_member after update of name on public.colleges
  for each row when (old.name is distinct from new.name)
  execute function private.rename_institution();

-- We checked who the institution is, so where its files come from is known.
create function private.mark_institution_material() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.institution_profiles
    where user_id = new.uploader_id and status = 'verified') then
    new.provenance_status := 'source_checked';
  end if;
  return new;
end $$;
create trigger institution_material before insert on public.materials
  for each row when (new.provenance_status = 'unverified' and new.uploader_id is not null)
  execute function private.mark_institution_material();

-- Functions that now know about institutions and no longer about teachers. Nothing else in them
-- has changed. ---------------------------------------------------------------------------

create or replace function private.claim_account_type(p_type text, p_accept_terms boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_profile public.profiles;
begin
  select * into v_profile from public.profiles where id = v_user for update;
  if v_profile.id is null or v_profile.account_status <> 'active' then
    raise exception 'NOT_ALLOWED';
  end if;
  if p_type not in ('student', 'institution')
    or (v_profile.account_type is not null and v_profile.account_type <> p_type) then
    raise exception 'ACCOUNT_TYPE_FIXED';
  end if;
  if v_profile.terms_accepted_at is null and p_accept_terms is not true then
    raise exception 'TERMS_REQUIRED';
  end if;
  update public.profiles set
    account_type = p_type,
    terms_version = coalesce(terms_version, 'draft-1'),
    terms_accepted_at = coalesce(terms_accepted_at, now())
  where id = v_user;
  return v_user;
end $$;

create or replace function private.user_can_upload(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = p_user and p.account_status = 'active' and (
      p.account_type = 'admin'
      or (p.account_type = 'institution' and exists (
        select 1 from public.institution_profiles i
        where i.user_id = p.id and i.status = 'verified'))
      or (p.account_type = 'student' and exists (
        select 1 from public.user_capabilities c
        where c.user_id = p.id and c.capability = 'upload' and c.revoked_at is null))));
$$;

create or replace function private.check_upload_metadata(p_user uuid, m jsonb) returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  v_type text := m ->> 'material_type';
begin
  if v_type is null or v_type <> all (private.upload_types(p_user)) then
    raise exception 'TYPE_NOT_ALLOWED';
  end if;
  if char_length(btrim(coalesce(m ->> 'title', ''))) not between 3 and 200
    or char_length(coalesce(m ->> 'description', '')) > 1000
    or char_length(coalesce(m ->> 'provenance_note', '')) > 500
    or char_length(coalesce(m ->> 'exam_session', '')) > 60
    or char_length(coalesce(m ->> 'paper_code', '')) > 40 then
    raise exception 'DETAILS_INVALID';
  end if;
  if (m ->> 'semester')::int is null or (m ->> 'semester')::int not between 1 and 10
    or (m ->> 'exam_year')::int not between 1950 and extract(year from now())::int + 1 then
    raise exception 'DETAILS_INVALID';
  end if;
  if (m ->> 'permission_confirmed')::boolean is not true then
    raise exception 'PERMISSION_REQUIRED';
  end if;
  if not exists (select 1 from public.subjects
    where id = (m ->> 'subject_id')::uuid and status = 'active') then
    raise exception 'SUBJECT_INVALID';
  end if;
  -- Published material needs a listed college; a typed one would not be searchable.
  perform private.check_place((m ->> 'university_id')::uuid, (m ->> 'college_id')::uuid, null);
  -- An institution speaks only for itself.
  if exists (select 1 from public.institution_profiles i
    join public.profiles p on p.id = i.user_id and p.account_type = 'institution'
    where i.user_id = p_user and (i.university_id, i.college_id)
      is distinct from ((m ->> 'university_id')::uuid, (m ->> 'college_id')::uuid)) then
    raise exception 'DETAILS_INVALID';
  end if;
exception when invalid_text_representation then
  raise exception 'DETAILS_INVALID';
end $$;

create or replace function private.can_see(p_viewer uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_viewer = p_user or (
    exists (select 1 from public.profiles where id = p_user and is_public
      and account_status = 'active' and account_type is not null
      -- An institution nobody has checked yet must not be found under its name.
      and (account_type <> 'institution' or is_verified))
    and not private.is_blocked(p_viewer, p_user));
$$;

create or replace function public.my_account() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id,
    'display_name', p.display_name,
    'bio', p.bio,
    'account_type', p.account_type,
    'account_status', p.account_status,
    'is_verified', p.is_verified,
    'is_public', p.is_public,
    'can_upload', private.user_can_upload(p.id),
    'onboarded', p.account_type = 'admin' or s.onboarding_completed_at is not null
      or i.user_id is not null,
    'student', case when s.user_id is not null then jsonb_build_object(
      'university_id', s.university_id, 'university_name', u.name,
      'college_id', s.college_id, 'college_name', coalesce(c.name, s.college_other),
      'college_other', s.college_other, 'semester', s.semester, 'programme_id', s.programme_id,
      'programme_name', (select name from public.programmes where id = s.programme_id),
      'major_subject_id', s.major_subject_id,
      'major_name', (select name from public.subjects where id = s.major_subject_id),
      'slots', jsonb_strip_nulls(jsonb_build_object(
        'MINOR', s.minor_subject_id, 'VAC1', s.vac1_subject_id, 'VAC2', s.vac2_subject_id,
        'MD', s.md_subject_id, 'AEC', s.aec_subject_id, 'SKILL', s.skill_subject_id))) end,
    'institution', case when i.user_id is not null then jsonb_build_object(
      'kind', i.kind, 'status', i.status, 'review_note', i.review_note,
      'name', private.institution_name(p.id),
      'university_id', i.university_id, 'university_other', i.university_other,
      'university_name', coalesce(iu.name, i.university_other),
      'college_id', i.college_id, 'college_other', i.college_other,
      'website', i.website, 'contact_name', i.contact_name, 'contact_role', i.contact_role,
      'message', i.message) end)
  from public.profiles p
  left join public.student_academic_profiles s on s.user_id = p.id
  left join public.universities u on u.id = s.university_id
  left join public.colleges c on c.id = s.college_id
  left join public.institution_profiles i on i.user_id = p.id
  left join public.universities iu on iu.id = i.university_id
  where p.id = (select auth.uid());
$$;

create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'pending_review', (select count(*) from public.materials where status = 'pending_review'),
    'applications', (select count(*) from public.contributor_applications where status = 'pending'),
    'institutions_waiting', (select count(*) from public.institution_profiles i
      join public.profiles p on p.id = i.user_id
      where i.status = 'pending' and p.account_status = 'active'),
    'reports', (select count(*) from public.material_reports where status = 'open'),
    'published', (select count(*) from public.materials where status = 'published'),
    'contributors', (select count(*) from public.user_capabilities c
      join public.profiles p on p.id = c.user_id
      where c.revoked_at is null and p.account_status = 'active'),
    'storage_bytes', (select coalesce(sum(file_size_bytes), 0) from public.materials));
end $$;

create or replace function public.contributors() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_viewer uuid := case when private.is_active_user() then auth.uid() end;
begin
  return (
    with work as (
      select m.uploader_id, m.uploader_display, m.published_at, m.download_count, s.name as subject
      from public.materials m
      join public.subjects s on s.id = m.subject_id
      join public.profiles p on p.id = m.uploader_id
      where m.status = 'published' and m.provenance_status <> 'team_created'
        and p.account_status = 'active' and p.account_type in ('student', 'institution')
        and (v_viewer is null or not private.is_blocked(v_viewer, p.id))),
    people as (
      select w.uploader_id, (array_agg(w.uploader_display order by w.published_at desc))[1] as name,
        count(*) as published, sum(w.download_count) as downloads
      from work w group by w.uploader_id),
    shown as (
      select x.*, p.account_type, p.is_verified from people x
      join public.profiles p on p.id = x.uploader_id
      order by x.published desc, x.downloads desc, x.name, x.uploader_id limit 300)
    select jsonb_build_object(
      'total', (select count(*) from people),
      'published', (select coalesce(sum(published), 0) from people),
      'downloads', (select coalesce(sum(downloads), 0) from people),
      'people', coalesce((select jsonb_agg(jsonb_build_object(
          'id', case when v_viewer is not null and private.can_see(v_viewer, x.uploader_id)
            then x.uploader_id end,
          'name', x.name, 'account_type', x.account_type, 'is_verified', x.is_verified,
          'published', x.published, 'downloads', x.downloads,
          'subjects', (select jsonb_agg(y.subject) from (
            select w.subject from work w where w.uploader_id = x.uploader_id
            group by w.subject order by count(*) desc, w.subject limit 3) y))
        order by x.published desc, x.downloads desc, x.name, x.uploader_id) from shown x), '[]')));
end $$;

create or replace function private.person_card(p_viewer uuid, p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'display_name', p.display_name,
    'account_type', p.account_type, 'is_verified', p.is_verified or p.account_type = 'admin',
    'university_name', coalesce(
      (select u.name from public.student_academic_profiles s
        join public.universities u on u.id = s.university_id where s.user_id = p.id),
      (select u.name from public.institution_profiles i
        join public.universities u on u.id = i.university_id
        where i.user_id = p.id and i.kind = 'college')),
    'following', exists (select 1 from public.follows
      where follower_id = p_viewer and following_id = p.id))
  from public.profiles p where p.id = p_user;
$$;

create or replace function private.award_badges(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_published int;
  v_trouble boolean;
  v_days int;
  v_helped int;
begin
  if not exists (select 1 from public.profiles
      where id = p_user and account_type = 'student' and account_status = 'active')
  then return; end if;
  -- Two changes at once must not both decide on an old count.
  perform pg_advisory_xact_lock(hashtextextended('badges:' || p_user::text, 0));
  select count(*) filter (where status = 'published'),
    coalesce(bool_or(status in ('hidden', 'removed') and reviewed_at > now() - interval '180 days'),
      false)
  into v_published, v_trouble
  from public.materials where uploader_id = p_user;
  select count(*) into v_days from public.user_active_days where user_id = p_user;
  -- Answering your own request does not count.
  select count(*) into v_helped from public.material_requests r
  join public.materials m on m.id = r.fulfilled_material_id and m.status = 'published'
  where r.status = 'fulfilled' and m.uploader_id = p_user and r.requester_id <> p_user;
  insert into public.user_badges (user_id, badge_id)
  select p_user, d.id from public.badge_definitions d
  where d.active and d.threshold <= case d.criteria_type
    when 'published' then v_published
    when 'published_clean' then case when v_trouble then 0 else v_published end
    when 'active_days' then v_days
    when 'requests_helped' then v_helped end
  on conflict do nothing;
end $$;

create or replace function public.my_feed(p_as_of timestamptz default null, p_after_score numeric default null,
  p_after_id uuid default null, p_limit int default 20, p_type text default null,
  p_semester int default null, p_college uuid default null, p_latest boolean default false)
returns table (id uuid, slug text, title text, material_type text, semester smallint,
  exam_year smallint, exam_session text, subject_name text, college_name text,
  university_name text, uploader_display text, download_count bigint, cursor_at text,
  score numeric, reasons text[], as_of text, description text, page_count int,
  like_count bigint, liked boolean, saved boolean, uploader_id uuid, uploader_verified boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := private.require_active();
  v_as_of timestamptz := least(coalesce(p_as_of, now()), now());
begin
  return query
  with me as (
    select s.university_id, s.college_id, s.semester, s.programme_id, s.major_subject_id as major,
      array_remove(array[s.minor_subject_id, s.vac1_subject_id, s.vac2_subject_id,
        s.md_subject_id, s.aec_subject_id, s.skill_subject_id], null) as subjects
    from public.student_academic_profiles s where s.user_id = v_user),
  known as (select exists (select 1 from me where major is not null or cardinality(subjects) > 0) as subjects),
  matched as (
    select m.*,
      exists (select 1 from me where me.major = m.subject_id) as by_major,
      exists (select 1 from me where m.subject_id = any (me.subjects)) as by_subject,
      exists (select 1 from me where me.semester = m.semester) as by_semester,
      exists (select 1 from me where me.college_id = m.college_id) as by_college,
      exists (select 1 from me where me.university_id = m.university_id) as by_university,
      exists (select 1 from me where me.programme_id = m.programme_id) as by_programme,
      (private.credited_uploader(m.uploader_id) is not null
        and m.provenance_status <> 'team_created'
        and exists (select 1 from public.follows f
          where f.follower_id = v_user and f.following_id = m.uploader_id)
        and private.can_see(v_user, m.uploader_id)) as by_following,
      exists (select 1 from public.material_download_events d
        where d.user_id = v_user and d.material_id = m.id and d.status = 'started'
          and d.created_at <= v_as_of) as downloaded
    from public.materials m
    where m.status = 'published' and m.published_at <= v_as_of
      and m.uploader_id is distinct from v_user
      and (p_type is null or m.material_type = p_type)
      and (p_semester is null or m.semester = p_semester)
      and (p_college is null or m.college_id = p_college)
      and not exists (select 1 from public.material_dismissals x
        where x.user_id = v_user and x.material_id = m.id)),
  scored as (
    select matched.*,
      (case when p_latest then extract(epoch from published_at) else
        case when by_major then 45 when by_subject then 35 else 0 end
        + case when by_semester then 25 else 0 end
        + case when by_college then 20 when by_university then 12 else 0 end
        + case when by_programme then 10 else 0 end
        + case when by_following then 12 else 0 end - case when downloaded then 15 else 0 end
        + greatest(0, 10 - extract(epoch from v_as_of - published_at) / 86400 / 9)
        end)::numeric(20, 4) as points
    from matched, known
    where p_latest or by_major or by_subject or by_programme or by_following
      or ((by_college or by_university) and not known.subjects)),
  page as (
    select * from scored r
    where p_after_score is null or (r.points, r.id) < (p_after_score, p_after_id)
    order by r.points desc, r.id desc
    limit least(greatest(coalesce(p_limit, 20), 1), 50))
  select r.id, r.slug, r.title, r.material_type, r.semester, r.exam_year, r.exam_session,
    s.name, c.name, u.name, r.uploader_display, r.download_count, r.published_at::text, r.points,
    array_remove(array[
      case when r.by_major then 'major' when r.by_subject then 'subject' end,
      case when r.by_semester then 'semester' end,
      case when r.by_college then 'college' when r.by_university then 'university' end,
      case when r.by_programme then 'programme' end,
      case when r.by_following then 'following' end], null),
    v_as_of::text, r.description, r.page_count::int, r.like_count::bigint,
    exists (select 1 from public.material_likes l
      where l.user_id = v_user and l.material_id = r.id),
    exists (select 1 from public.material_saves k
      where k.user_id = v_user and k.material_id = r.id),
    person.id, coalesce(person.is_verified, false)
  from page r
  join public.subjects s on s.id = r.subject_id
  join public.universities u on u.id = r.university_id
  left join public.colleges c on c.id = r.college_id
  left join public.profiles person on person.id = private.credited_uploader(r.uploader_id)
    and r.provenance_status <> 'team_created' and private.can_see(v_user, person.id)
  order by r.points desc, r.id desc;
end $$;

drop function public.admin_users(text, text);
create function public.admin_users(p_query text default null, p_filter text default 'all')
returns table (id uuid, display_name text, email text, account_type text, account_status text,
  is_verified boolean, can_upload boolean, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_query text := nullif(lower(btrim(p_query)), '');
begin
  perform private.require_admin();
  return query
  select p.id, p.display_name, private.mask_email(u.email::text), p.account_type,
    p.account_status, p.is_verified, private.user_can_upload(p.id),
    p.created_at
  from public.profiles p
  join auth.users u on u.id = p.id
  where (v_query is null or position(v_query in lower(p.display_name)) > 0
      or lower(u.email::text) = v_query or p.id::text = v_query)
    and case p_filter
      when 'institutions' then p.account_type = 'institution'
      when 'uploaders' then private.user_can_upload(p.id)
      when 'suspended' then p.account_status = 'suspended'
      when 'admins' then p.account_type = 'admin'
      else true end
  order by p.created_at desc
  limit 50;
end $$;

create or replace function public.admin_user(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return (select jsonb_build_object(
    'id', p.id, 'display_name', p.display_name, 'email', private.mask_email(u.email::text),
    'bio', p.bio, 'account_type', p.account_type, 'account_status', p.account_status,
    'status_reason', p.status_reason, 'is_verified', p.is_verified, 'created_at', p.created_at,
    'can_upload', private.user_can_upload(p.id),
    'semester', s.semester,
    'places', coalesce((select jsonb_agg(x.place order by x.place) from (
      select un.name || coalesce(', ' || coalesce(c.name, s.college_other), '') as place
      from public.universities un left join public.colleges c on c.id = s.college_id
      where un.id = s.university_id
      union all
      select private.institution_name(p.id) where p.account_type = 'institution') x), '[]'),
    'uploads', (select count(*) from public.materials where uploader_id = p.id),
    'history', coalesce((select jsonb_agg(jsonb_build_object('status', h.new_status,
        'reason', h.reason, 'at', h.created_at) order by h.created_at desc)
      from public.user_status_history h where h.user_id = p.id), '[]'))
  from public.profiles p
  join auth.users u on u.id = p.id
  left join public.student_academic_profiles s on s.user_id = p.id
  where p.id = p_user);
end $$;

create or replace function public.admin_change_user(p_user uuid, p_change text, p_reason text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.profiles;
  v_reason text := nullif(left(btrim(p_reason), 500), '');
begin
  perform private.require_admin();
  select * into v from public.profiles where id = p_user for update;
  if v.id is null then raise exception 'USER_UNKNOWN'; end if;
  if v.id = auth.uid() then raise exception 'NOT_YOURSELF'; end if;
  if v_reason is null
    and p_change in ('unverify', 'revoke_upload', 'suspend') then
    raise exception 'REASON_REQUIRED';
  end if;

  if p_change in ('verify', 'unverify') and v.account_type = 'student' then
    -- The tick means "we checked this contributor", so only people who can upload may get it.
    if p_change = 'verify' and not private.user_can_upload(p_user) then
      raise exception 'CHANGE_NOT_POSSIBLE';
    end if;
    update public.profiles set is_verified = p_change = 'verify' where id = p_user;
  elsif p_change in ('grant_upload', 'revoke_upload') and v.account_type = 'student' then
    if p_change = 'grant_upload' then
      insert into public.user_capabilities (user_id, capability, granted_by)
      values (p_user, 'upload', auth.uid())
      on conflict (user_id, capability)
      do update set revoked_at = null, granted_by = auth.uid(), granted_at = now();
    else
      update public.user_capabilities set revoked_at = now()
      where user_id = p_user and capability = 'upload' and revoked_at is null;
    end if;
  elsif (p_change = 'suspend' and v.account_status = 'active')
    or (p_change = 'unsuspend' and v.account_status = 'suspended') then
    update public.profiles set
      account_status = case p_change when 'suspend' then 'suspended' else 'active' end,
      status_reason = case p_change when 'suspend' then v_reason end
    where id = p_user;
    insert into public.user_status_history (user_id, old_status, new_status, reason, changed_by)
    values (p_user, v.account_status,
      case p_change when 'suspend' then 'suspended' else 'active' end, v_reason, auth.uid());
  else
    raise exception 'CHANGE_NOT_POSSIBLE';
  end if;
  perform private.audit('user.' || p_change, 'profile', p_user,
    jsonb_build_object('name', v.display_name, 'reason', v_reason));
end $$;

-- Nothing refers to these any more, and they are empty (checked at the top).
drop function public.save_teacher_profile(jsonb, text, boolean);
drop table public.teacher_subjects;
drop table public.teacher_profiles;
drop function private.on_teacher_status();
delete from public.platform_settings where key = 'teacher_upload_types';

-- Registering ------------------------------------------------------------------------

-- Saving again after a refusal asks for a new check. A verified institution can change its
-- contact details, but not which institution it is.
create function public.save_institution_profile(
  p_kind text,
  p_university_id uuid default null,
  p_university_other text default null,
  p_college_id uuid default null,
  p_college_other text default null,
  p_website text default null,
  p_contact_name text default null,
  p_contact_role text default null,
  p_message text default null,
  p_authorised boolean default false,
  p_accept_terms boolean default false
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_old public.institution_profiles;
  v_university_other text := nullif(regexp_replace(btrim(p_university_other), '\s+', ' ', 'g'), '');
  v_college_other text := nullif(regexp_replace(btrim(p_college_other), '\s+', ' ', 'g'), '');
begin
  v_user := private.claim_account_type('institution', p_accept_terms);
  select * into v_old from public.institution_profiles where user_id = v_user for update;
  if v_old.status = 'verified' then
    update public.institution_profiles set
      website = nullif(btrim(p_website), ''),
      contact_name = btrim(p_contact_name), contact_role = btrim(p_contact_role)
    where user_id = v_user;
    return;
  end if;
  if p_authorised is not true then raise exception 'TERMS_REQUIRED'; end if;
  if p_university_id is not null and not exists (
    select 1 from public.universities where id = p_university_id and status = 'active') then
    raise exception 'UNIVERSITY_REQUIRED';
  end if;
  if p_college_id is not null and not exists (
    select 1 from public.colleges where id = p_college_id and status = 'active') then
    raise exception 'COLLEGE_INVALID';
  end if;
  if exists (select 1 from public.institution_profiles where status = 'verified'
    and kind = p_kind and case p_kind when 'college' then college_id = p_college_id
      else university_id = p_university_id end) then
    raise exception 'INSTITUTION_TAKEN';
  end if;
  insert into public.institution_profiles as i (user_id, kind, university_id, university_other,
    college_id, college_other, website, contact_name, contact_role, message)
  values (v_user, p_kind, p_university_id, v_university_other, p_college_id, v_college_other,
    nullif(btrim(p_website), ''), btrim(p_contact_name), btrim(p_contact_role),
    nullif(btrim(p_message), ''))
  on conflict (user_id) do update set
    kind = excluded.kind, university_id = excluded.university_id,
    university_other = excluded.university_other, college_id = excluded.college_id,
    college_other = excluded.college_other, website = excluded.website,
    contact_name = excluded.contact_name, contact_role = excluded.contact_role,
    message = excluded.message, status = 'pending';
exception when check_violation or not_null_violation then
  raise exception 'DETAILS_INVALID';
end $$;

-- Names only. Two entries with the same name are shown once. The mark means the institution
-- itself has joined, not just that it is on the list.
create function public.home_institutions() returns jsonb
language sql stable security definer set search_path = '' as $$
  with members as (
    select i.kind, case i.kind when 'college' then i.college_id else i.university_id end as id
    from public.institution_profiles i join public.profiles p on p.id = i.user_id
    where i.status = 'verified' and p.account_status = 'active'),
  listed as (
    select 'university' as kind, id, name from public.universities
      where status = 'active' and on_home
    union all
    select 'college', id, name from public.colleges where status = 'active' and on_home),
  shown as (
    select l.kind, min(l.name) as name, bool_or(m.id is not null) as member
    from listed l left join members m on m.kind = l.kind and m.id = l.id
    where private.setting('home_institutions') = 'true'
    group by l.kind, lower(l.name))
  select jsonb_build_object(
    'universities', coalesce(jsonb_agg(jsonb_build_object('name', name, 'member', member)
      order by member desc, name) filter (where kind = 'university'), '[]'),
    'colleges', coalesce(jsonb_agg(jsonb_build_object('name', name, 'member', member)
      order by member desc, name) filter (where kind = 'college'), '[]'))
  from shown;
$$;

-- Admin --------------------------------------------------------------------------------

-- The full email address is shown, because the admin has to write to it to check the sender.
create function public.admin_institutions(p_status text default 'pending') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.updated_at) from (
    select i.user_id as id, i.kind, private.institution_name(i.user_id) as name,
      coalesce(un.name, i.university_other) as university_name,
      i.university_other, i.college_other, i.website, i.contact_name, i.contact_role, i.message,
      i.status, i.review_note, u.email::text as email, p.account_status, i.updated_at,
      (select count(*) from public.materials m where m.uploader_id = i.user_id) as uploads
    from public.institution_profiles i
    join public.profiles p on p.id = i.user_id
    join auth.users u on u.id = i.user_id
    left join public.universities un on un.id = i.university_id
    where i.status = p_status
    order by i.updated_at limit 100) x), '[]');
end $$;

-- Decisions: verify, reject, revoke. For a typed name, p_university or p_college says which
-- entry on the list is meant. Without one the name is added to the list.
create function public.admin_review_institution(p_user uuid, p_decision text,
  p_note text default null, p_university uuid default null, p_college uuid default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.institution_profiles;
  v_note text := nullif(left(btrim(p_note), 500), '');
begin
  perform private.require_admin();
  select * into v from public.institution_profiles where user_id = p_user for update;
  if v.user_id is null then raise exception 'USER_UNKNOWN'; end if;
  if (p_decision in ('verify', 'reject') and v.status <> 'pending')
    or (p_decision = 'revoke' and v.status <> 'verified') then
    raise exception 'ALREADY_REVIEWED';
  end if;
  if p_decision in ('reject', 'revoke') and v_note is null then
    raise exception 'REASON_REQUIRED';
  end if;

  if p_decision = 'verify' then
    if v.university_other is not null then
      v.university_id := coalesce(p_university,
        public.admin_save_entry('university', null, v.university_other, true));
    end if;
    if v.college_other is not null then
      v.college_id := coalesce(p_college,
        public.admin_save_entry('college', null, v.college_other, true));
    end if;
    perform private.check_place(v.university_id, v.college_id, null);
    begin
      update public.institution_profiles set status = 'verified',
        university_id = v.university_id, university_other = null,
        college_id = v.college_id, college_other = null,
        review_note = v_note, reviewed_by = auth.uid(), reviewed_at = now()
      where user_id = p_user;
    exception when unique_violation then
      raise exception 'INSTITUTION_TAKEN';
    end;
    -- The trigger above puts the institution's name on the account.
    update public.profiles set is_verified = true, is_public = true where id = p_user;
  elsif p_decision in ('reject', 'revoke') then
    update public.institution_profiles set
      status = case p_decision when 'reject' then 'rejected' else 'revoked' end,
      review_note = v_note, reviewed_by = auth.uid(), reviewed_at = now()
    where user_id = p_user;
    update public.profiles set is_verified = false, is_public = false,
      display_name = v.contact_name
    where id = p_user;
  else
    raise exception 'DETAILS_INVALID';
  end if;
  perform private.audit('institution.' || p_decision, 'profile', p_user,
    jsonb_build_object('name', private.institution_name(p_user), 'reason', v_note));
end $$;

create function public.admin_home_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'shown', private.setting('home_institutions') = 'true',
    'entries', coalesce((select jsonb_agg(to_jsonb(x) order by x.name, x.id) from (
      select 'university' as kind, id, name, on_home from public.universities
        where status = 'active'
      union all
      select 'college', id, name, on_home from public.colleges where status = 'active') x), '[]'));
end $$;

create function public.admin_show_home_list(p_shown boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if p_shown is null then raise exception 'DETAILS_INVALID'; end if;
  update public.platform_settings set value = to_jsonb(p_shown), updated_at = now()
  where key = 'home_institutions';
  perform private.audit(case when p_shown then 'home.show' else 'home.hide' end, 'setting', null,
    '{}');
end $$;

create function public.admin_set_on_home(p_kind text, p_ids uuid[], p_shown boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
  v_count int;
begin
  perform private.require_admin();
  if p_shown is null then raise exception 'DETAILS_INVALID'; end if;
  if p_kind = 'university' then
    update public.universities set on_home = p_shown where id = any (p_ids);
    select min(name) into v_name from public.universities where id = any (p_ids);
  elsif p_kind = 'college' then
    update public.colleges set on_home = p_shown where id = any (p_ids);
    select min(name) into v_name from public.colleges where id = any (p_ids);
  end if;
  if v_name is null then raise exception 'DETAILS_INVALID'; end if;
  v_count := cardinality(p_ids);
  perform private.audit(case when p_shown then 'home.add' else 'home.remove' end, p_kind,
    case when v_count = 1 then p_ids[1] end,
    jsonb_build_object('name', case when v_count = 1 then v_name else v_count::text end));
end $$;

-- Notifications ------------------------------------------------------------------------

alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'request_fulfilled', 'request_rejected', 'application_approved', 'application_rejected',
  'material_published', 'material_rejected', 'material_taken_down', 'material_shared',
  'badge_earned', 'institution_verified', 'institution_rejected', 'institution_revoked'));

create function private.on_institution_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status <> 'pending' then
    perform private.notify(new.user_id, 'institution_' || new.status, null);
  end if;
  return null;
end $$;
create trigger tell_institution after update of status on public.institution_profiles
  for each row when (old.status is distinct from new.status)
  execute function private.on_institution_status();

revoke execute on all functions in schema private from public;
revoke execute on function private.institution_name, private.keep_institution_name,
  private.rename_institution, private.mark_institution_material, private.on_institution_status
  from anon, authenticated;
revoke execute on function public.admin_users, public.save_institution_profile, public.home_institutions,
  public.admin_institutions, public.admin_review_institution, public.admin_home_list,
  public.admin_show_home_list, public.admin_set_on_home from public, anon, authenticated;
grant execute on function public.home_institutions to anon, authenticated;
grant execute on function public.admin_users, public.save_institution_profile, public.admin_institutions,
  public.admin_review_institution, public.admin_home_list, public.admin_show_home_list,
  public.admin_set_on_home to authenticated;
