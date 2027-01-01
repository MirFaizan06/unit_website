-- Phase 6: personal feed, saved material, requests for missing material and the daily quote.

create table public.material_saves (
  user_id uuid not null references public.profiles (id) on delete cascade,
  material_id uuid not null references public.materials (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, material_id)
);
-- "Do not show me this again" in the feed.
create table public.material_dismissals (
  user_id uuid not null references public.profiles (id) on delete cascade,
  material_id uuid not null references public.materials (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, material_id)
);

create table public.material_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles (id) on delete cascade,
  university_id uuid not null references public.universities (id),
  college_id uuid references public.colleges (id),
  college_other text check (char_length(btrim(college_other)) between 2 and 200),
  subject_id uuid not null references public.subjects (id),
  semester smallint not null check (semester between 1 and 10),
  title text not null check (char_length(btrim(title)) between 3 and 200),
  material_type text not null
    check (material_type in ('pyq', 'notes', 'model_paper', 'mock_test')),
  exam_year smallint check (exam_year between 1950 and 2100),
  details text check (char_length(details) <= 500),
  status text not null default 'open'
    check (status in ('open', 'fulfilled', 'closed', 'rejected')),
  fulfilled_material_id uuid references public.materials (id) on delete set null,
  resolved_by uuid references public.profiles (id) on delete set null,
  resolution_note text check (char_length(resolution_note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint one_college_source check (college_id is null or college_other is null)
);
create index on public.material_requests (status, created_at desc, id desc);
create index on public.material_requests (requester_id, created_at desc);
create trigger touch before update on public.material_requests
  for each row execute function private.set_updated_at();

create table public.daily_quotes (
  id uuid primary key default gen_random_uuid(),
  quote_text text not null check (char_length(btrim(quote_text)) between 3 and 300),
  attribution text check (char_length(attribution) <= 120),
  language_code text not null check (language_code in ('en', 'ur')),
  active boolean not null default true,
  display_date date,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (language_code, display_date)
);

alter table public.material_saves enable row level security;
alter table public.material_dismissals enable row level security;
alter table public.material_requests enable row level security;
alter table public.daily_quotes enable row level security;
revoke all on public.material_saves, public.material_dismissals, public.material_requests,
  public.daily_quotes from anon, authenticated;

create function private.require_active() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_active_user() then raise exception 'NOT_ALLOWED'; end if;
  return auth.uid();
end $$;

-- Feed -------------------------------------------------------------------------
-- A plain sum of points, so every suggestion can be explained:
--   subject 35, semester 25, own college 20 or else own university 12, programme 10,
--   up to 10 for being new, minus 15 if already downloaded.
-- Something must match the person; being new is not enough. p_as_of comes back from the
-- first page, so scores do not move while someone pages through.
create function public.my_feed(p_as_of timestamptz default null, p_after_score numeric default null,
  p_after_id uuid default null, p_limit int default 20)
returns table (id uuid, slug text, title text, material_type text, semester smallint,
  exam_year smallint, exam_session text, subject_name text, college_name text,
  university_name text, uploader_display text, download_count bigint, cursor_at text,
  score numeric, reasons text[], as_of text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := private.require_active();
  v_as_of timestamptz := least(coalesce(p_as_of, now()), now());
begin
  return query
  with me as (
    select s.university_id, s.college_id, s.semester, s.programme_id,
      array_remove(array[s.minor_subject_id, s.vac1_subject_id, s.vac2_subject_id,
        s.md_subject_id, s.aec_subject_id, s.skill_subject_id, s.major_ct1_subject_id,
        s.major_ct2_subject_id, s.major_ct3_subject_id], null) as subjects
    from public.student_academic_profiles s where s.user_id = v_user),
  taught as (select * from public.teacher_subjects where teacher_id = v_user),
  matched as (
    select m.*,
      exists (select 1 from me where m.subject_id = any (me.subjects))
        or exists (select 1 from taught where taught.subject_id = m.subject_id) as by_subject,
      exists (select 1 from me where me.semester = m.semester) as by_semester,
      exists (select 1 from me where me.college_id = m.college_id)
        or exists (select 1 from taught where taught.college_id = m.college_id) as by_college,
      exists (select 1 from me where me.university_id = m.university_id)
        or exists (select 1 from taught where taught.university_id = m.university_id)
        as by_university,
      exists (select 1 from me where me.programme_id = m.programme_id) as by_programme,
      exists (select 1 from public.material_download_events d
        where d.user_id = v_user and d.material_id = m.id and d.status = 'started'
          and d.created_at <= v_as_of) as downloaded
    from public.materials m
    where m.status = 'published' and m.published_at <= v_as_of
      and m.uploader_id is distinct from v_user
      and not exists (select 1 from public.material_dismissals x
        where x.user_id = v_user and x.material_id = m.id)),
  scored as (
    select matched.*,
      (case when by_subject then 35 else 0 end + case when by_semester then 25 else 0 end
        + case when by_college then 20 when by_university then 12 else 0 end
        + case when by_programme then 10 else 0 end - case when downloaded then 15 else 0 end
        + greatest(0, 10 - extract(epoch from v_as_of - published_at) / 86400 / 9)
        )::numeric(8, 4) as points
    from matched
    -- A semester number alone says nothing about another university's course.
    where by_subject or by_college or by_university or by_programme)
  select r.id, r.slug, r.title, r.material_type, r.semester, r.exam_year, r.exam_session,
    s.name, c.name, u.name, r.uploader_display, r.download_count, r.published_at::text, r.points,
    array_remove(array[
      case when r.by_subject then 'subject' end, case when r.by_semester then 'semester' end,
      case when r.by_college then 'college' when r.by_university then 'university' end,
      case when r.by_programme then 'programme' end], null),
    v_as_of::text
  from scored r
  join public.subjects s on s.id = r.subject_id
  join public.universities u on u.id = r.university_id
  left join public.colleges c on c.id = r.college_id
  where p_after_score is null or (r.points, r.id) < (p_after_score, p_after_id)
  order by r.points desc, r.id desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
end $$;

create function public.dismiss_material(p_material uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.material_dismissals (user_id, material_id)
  select private.require_active(), id from public.materials
  where id = p_material and status = 'published'
  on conflict do nothing;
end $$;
create function public.reset_feed() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.material_dismissals where user_id = private.require_active();
end $$;

-- Saved and downloaded -----------------------------------------------------------

-- States the wanted result instead of flipping it, so a repeated press does no harm.
create function public.set_saved(p_material uuid, p_saved boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_active();
begin
  if p_saved then
    if not exists (select 1 from public.materials where id = p_material and status = 'published')
    then raise exception 'MATERIAL_UNAVAILABLE'; end if;
    insert into public.material_saves (user_id, material_id) values (v_user, p_material)
    on conflict do nothing;
  else
    delete from public.material_saves where user_id = v_user and material_id = p_material;
  end if;
  return coalesce(p_saved, false);
end $$;
create function public.is_saved(p_material uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.material_saves
    where user_id = (select auth.uid()) and material_id = p_material);
$$;

create function public.my_library(p_kind text) returns table (id uuid, slug text, title text,
  material_type text, semester smallint, exam_year smallint, exam_session text,
  subject_name text, college_name text, university_name text, uploader_display text,
  download_count bigint, cursor_at text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := private.require_active();
begin
  return query
  with mine as (
    select material_id, max(created_at) as at from public.material_saves
    where user_id = v_user and p_kind = 'saved' group by material_id
    union all
    select material_id, max(created_at) from public.material_download_events
    where user_id = v_user and status = 'started' and p_kind = 'downloaded' group by material_id)
  select m.id, m.slug, m.title, m.material_type, m.semester, m.exam_year, m.exam_session, s.name,
    c.name, u.name, m.uploader_display, m.download_count, mine.at::text
  from mine join public.materials m on m.id = mine.material_id and m.status = 'published'
  join public.subjects s on s.id = m.subject_id
  join public.universities u on u.id = m.university_id
  left join public.colleges c on c.id = m.college_id
  order by mine.at desc, m.id limit 100;
end $$;

-- Requests -----------------------------------------------------------------------

-- What is already here, or already asked for. Shown before a request is sent.
create function public.request_suggestions(p_university uuid, p_subject uuid, p_semester int)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_active();
  return jsonb_build_object(
    'materials', coalesce((select jsonb_agg(jsonb_build_object('slug', x.slug, 'title', x.title,
        'material_type', x.material_type))
      from (select slug, title, material_type from public.materials
        where status = 'published' and subject_id = p_subject and semester = p_semester
          and university_id = p_university
        order by published_at desc limit 5) x), '[]'),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('title', x.title,
        'material_type', x.material_type))
      from (select title, material_type from public.material_requests
        where status = 'open' and subject_id = p_subject and semester = p_semester
          and university_id = p_university
        order by created_at desc limit 5) x), '[]'));
end $$;

create function public.create_request(p_details jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_active();
  v_id uuid;
  v_college_other text := nullif(regexp_replace(btrim(p_details ->> 'college_other'), '\s+', ' ', 'g'), '');
begin
  perform 1 from public.profiles where id = v_user for update;
  if (select count(*) from public.material_requests
      where requester_id = v_user and created_at > now() - interval '1 day') >= 5 then
    raise exception 'RATE_LIMITED';
  end if;
  perform private.check_place((p_details ->> 'university_id')::uuid,
    (p_details ->> 'college_id')::uuid, v_college_other);
  if not exists (select 1 from public.subjects
      where id = (p_details ->> 'subject_id')::uuid and status = 'active') then
    raise exception 'SUBJECT_INVALID';
  end if;
  if exists (select 1 from public.material_requests where requester_id = v_user
      and status = 'open' and subject_id = (p_details ->> 'subject_id')::uuid
      and semester = (p_details ->> 'semester')::smallint
      and material_type = p_details ->> 'material_type'
      and lower(btrim(title)) = lower(btrim(p_details ->> 'title'))) then
    raise exception 'ALREADY_REQUESTED';
  end if;
  insert into public.material_requests (requester_id, university_id, college_id, college_other,
    subject_id, semester, title, material_type, exam_year, details)
  values (v_user, (p_details ->> 'university_id')::uuid, (p_details ->> 'college_id')::uuid,
    v_college_other, (p_details ->> 'subject_id')::uuid, (p_details ->> 'semester')::smallint,
    btrim(p_details ->> 'title'), p_details ->> 'material_type',
    (p_details ->> 'exam_year')::smallint, nullif(btrim(p_details ->> 'details'), ''))
  returning id into v_id;
  return v_id;
exception
  when check_violation or invalid_text_representation or not_null_violation
    or numeric_value_out_of_range then
    raise exception 'DETAILS_INVALID';
end $$;

-- Never says who asked: 'mine' is all another person can learn.
create function public.list_requests(p_scope text default 'open', p_university uuid default null,
  p_subject uuid default null, p_semester int default null, p_after_at timestamptz default null,
  p_after_id uuid default null)
returns table (id uuid, title text, material_type text, status text, subject_name text,
  college_name text, university_name text, semester smallint, exam_year smallint, details text,
  mine boolean, resolution_note text, material_slug text, material_title text, cursor_at text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := private.require_active();
begin
  return query
  select r.id, r.title, r.material_type, r.status, s.name, coalesce(c.name, r.college_other),
    u.name, r.semester, r.exam_year,
    -- Free text could carry something personal, so only the requester and admins see it.
    case when r.requester_id = v_user or private.is_admin() then r.details end,
    r.requester_id = v_user,
    case when r.requester_id = v_user or private.is_admin() then r.resolution_note end,
    m.slug, m.title, r.created_at::text
  from public.material_requests r
  join public.subjects s on s.id = r.subject_id
  join public.universities u on u.id = r.university_id
  left join public.colleges c on c.id = r.college_id
  left join public.materials m on m.id = r.fulfilled_material_id and m.status = 'published'
  where case p_scope when 'mine' then r.requester_id = v_user
      when 'fulfilled' then r.status = 'fulfilled' and m.id is not null
      else r.status = 'open' end
    and (p_university is null or r.university_id = p_university)
    and (p_subject is null or r.subject_id = p_subject)
    and (p_semester is null or r.semester = p_semester)
    and (p_after_at is null or (r.created_at, r.id) < (p_after_at, p_after_id))
  order by r.created_at desc, r.id desc limit 20;
end $$;

-- The person who asked, or an admin, says which published material answers it.
create function public.resolve_request(p_request uuid, p_status text, p_material_slug text default null,
  p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_active();
  v_admin boolean := private.is_admin();
  v public.material_requests;
  v_material uuid;
  v_note text := nullif(left(btrim(p_note), 500), '');
begin
  select * into v from public.material_requests where id = p_request for update;
  if v.id is null or not (v_admin or v.requester_id = v_user) then
    raise exception 'NOT_ALLOWED';
  end if;
  if v.status <> 'open' then raise exception 'ALREADY_REVIEWED'; end if;
  if p_status = 'fulfilled' then
    select id into v_material from public.materials
    where slug = p_material_slug and status = 'published' and subject_id = v.subject_id;
    if v_material is null then raise exception 'ANSWER_INVALID'; end if;
  elsif p_status = 'rejected' then
    if not v_admin then raise exception 'NOT_ALLOWED'; end if;
    if v_note is null then raise exception 'REASON_REQUIRED'; end if;
  elsif p_status is distinct from 'closed' then
    raise exception 'DETAILS_INVALID';
  end if;
  update public.material_requests set status = p_status, fulfilled_material_id = v_material,
    resolved_by = v_user, resolution_note = v_note
  where id = p_request;
  if v_admin and v.requester_id <> v_user then
    perform private.audit('request.' || p_status, 'request', p_request,
      jsonb_build_object('name', v.title, 'reason', v_note));
  end if;
end $$;

-- Quote ---------------------------------------------------------------------------

-- The same quote all day for everyone: one set for the date, or else the next in turn.
create function public.quote_of_the_day(p_language text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  turn as (
    select q.*, row_number() over (order by q.created_at, q.id) - 1 as n, count(*) over () as total
    from public.daily_quotes q
    where q.active and q.language_code = p_language and q.display_date is null)
  select coalesce(
    (select jsonb_build_object('text', quote_text, 'attribution', attribution)
      from public.daily_quotes, today
      where active and language_code = p_language and display_date = today.d),
    (select jsonb_build_object('text', quote_text, 'attribution', attribution)
      from turn, today where n = (today.d - date '2026-01-01') % total));
$$;

create function public.admin_quotes() returns table (id uuid, quote_text text, attribution text,
  language_code text, active boolean, display_date text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return query select q.id, q.quote_text, q.attribution, q.language_code, q.active,
    q.display_date::text
  from public.daily_quotes q order by q.created_at desc limit 200;
end $$;

create function public.admin_save_quote(p_id uuid, p_text text, p_attribution text,
  p_language text, p_active boolean, p_date date default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := p_id;
begin
  perform private.require_admin();
  if p_id is null then
    insert into public.daily_quotes
      (quote_text, attribution, language_code, active, display_date, created_by)
    values (btrim(p_text), nullif(btrim(p_attribution), ''), p_language, p_active, p_date,
      auth.uid())
    returning id into v_id;
  else
    update public.daily_quotes set quote_text = btrim(p_text),
      attribution = nullif(btrim(p_attribution), ''), language_code = p_language,
      active = p_active, display_date = p_date
    where id = p_id;
    if not found then raise exception 'DETAILS_INVALID'; end if;
  end if;
  perform private.audit('quote.save', 'quote', v_id,
    jsonb_build_object('name', left(btrim(p_text), 80), 'active', p_active));
exception
  when unique_violation then raise exception 'DATE_TAKEN';
  when check_violation or not_null_violation then raise exception 'DETAILS_INVALID';
end $$;

revoke execute on all functions in schema private from public;
do $$
declare
  f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in ('my_feed', 'dismiss_material',
      'reset_feed', 'set_saved', 'is_saved', 'my_library', 'request_suggestions',
      'create_request', 'list_requests', 'resolve_request', 'quote_of_the_day', 'admin_quotes',
      'admin_save_quote')
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
