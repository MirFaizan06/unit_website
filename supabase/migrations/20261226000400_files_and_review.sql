-- Phase 4: uploads, review and downloads.
-- Functions named service_* are for the file service only (service role). It has already
-- checked the person's token and passes their id. Browser roles cannot call them.

create table public.platform_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
insert into public.platform_settings (key, value) values
  ('team_label', '"Tech Bytes Design Team"'),
  ('max_upload_bytes', '20000000'),
  ('teacher_upload_types', '["notes"]'),
  ('student_upload_types', '["notes"]'),
  ('uploads_per_day', '20'),
  ('downloads_per_hour', '60'),
  ('ad_gate_enabled', 'false');

create table public.upload_intents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  object_key text not null unique,
  content_type text not null,
  declared_bytes bigint not null,
  metadata jsonb not null,
  material_id uuid references public.materials (id) on delete set null,
  consumed_at timestamptz,
  expires_at timestamptz not null default now() + interval '10 minutes',
  created_at timestamptz not null default now()
);
create index on public.upload_intents (user_id, created_at desc);

create table public.material_download_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  material_id uuid not null references public.materials (id) on delete cascade,
  intent_id uuid not null,
  status text not null default 'authorized' check (status in ('authorized', 'started')),
  counted boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, intent_id)
);
create index on public.material_download_events (user_id, created_at desc);
create index on public.material_download_events (material_id, user_id, created_at desc);

create table public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references public.profiles (id) on delete set null,
  action text not null,
  target_type text not null,
  target_id uuid,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index on public.admin_audit_log (created_at desc);

alter table public.materials add column file_etag text;
alter table public.materials add column review_reason text check (review_reason in (
  'unreadable', 'wrong_details', 'duplicate', 'no_permission', 'personal_information', 'other'));

alter table public.platform_settings enable row level security;
alter table public.upload_intents enable row level security;
alter table public.material_download_events enable row level security;
alter table public.admin_audit_log enable row level security;
create policy admin_read on public.admin_audit_log for select to authenticated
  using ((select private.is_admin()));
revoke all on public.platform_settings, public.upload_intents, public.material_download_events,
  public.admin_audit_log from anon, authenticated;
grant select on public.admin_audit_log to authenticated;

create function private.setting(p_key text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select value from public.platform_settings where key = p_key;
$$;

create function private.upload_types(p_user uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select case
    when not private.user_can_upload(p_user) then array[]::text[]
    when p.account_type = 'admin' then array['pyq', 'notes', 'model_paper', 'mock_test']
    else array(select jsonb_array_elements_text(private.setting(p.account_type || '_upload_types')))
  end
  from public.profiles p where p.id = p_user;
$$;

-- What the upload form should offer.
create function public.my_upload_options() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'types', to_jsonb(coalesce(private.upload_types((select auth.uid())), array[]::text[])),
    'max_bytes', private.setting('max_upload_bytes'));
$$;

-- Raises a short code when the details of an upload are not acceptable.
create function private.check_upload_metadata(p_user uuid, m jsonb) returns void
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
exception when invalid_text_representation then
  raise exception 'DETAILS_INVALID';
end $$;

create function public.service_begin_upload(
  p_user uuid, p_content_type text, p_size bigint, p_metadata jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_intent public.upload_intents;
begin
  -- Locks the person's row, so parallel requests cannot slip past the daily limit.
  perform 1 from public.profiles where id = p_user for update;
  if not coalesce(private.user_can_upload(p_user), false) then
    raise exception 'NOT_ALLOWED';
  end if;
  if p_content_type is distinct from 'application/pdf' then
    raise exception 'FILE_TYPE';
  end if;
  if p_size is null or p_size <= 0
    or p_size > (private.setting('max_upload_bytes'))::bigint then
    raise exception 'FILE_SIZE';
  end if;
  if (select count(*) from public.upload_intents
      where user_id = p_user and created_at > now() - interval '1 day')
    >= (private.setting('uploads_per_day'))::int then
    raise exception 'RATE_LIMITED';
  end if;
  perform private.check_upload_metadata(p_user, p_metadata);
  insert into public.upload_intents (user_id, object_key, content_type, declared_bytes, metadata)
  values (p_user,
    'materials/' || to_char(now(), 'YYYY') || '/' || gen_random_uuid() || '/original.pdf',
    p_content_type, p_size, p_metadata)
  returning * into v_intent;
  return jsonb_build_object('upload_id', v_intent.id, 'object_key', v_intent.object_key,
    'expires_at', v_intent.expires_at);
end $$;

create function public.service_get_upload(p_user uuid, p_upload uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_intent public.upload_intents;
begin
  select * into v_intent from public.upload_intents where id = p_upload and user_id = p_user;
  if v_intent.id is null then raise exception 'UPLOAD_UNKNOWN'; end if;
  if v_intent.consumed_at is null and v_intent.expires_at < now() then
    raise exception 'UPLOAD_EXPIRED';
  end if;
  return jsonb_build_object('object_key', v_intent.object_key,
    'declared_bytes', v_intent.declared_bytes, 'material_id', v_intent.material_id);
end $$;

-- Safe to repeat: a second call returns the same material.
create function public.service_finish_upload(
  p_user uuid, p_upload uuid, p_size bigint, p_etag text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_intent public.upload_intents;
  m jsonb;
  v_id uuid := gen_random_uuid();
  v_practice boolean;
  v_admin boolean;
begin
  select * into v_intent from public.upload_intents
  where id = p_upload and user_id = p_user for update;
  if v_intent.id is null then raise exception 'UPLOAD_UNKNOWN'; end if;
  if v_intent.consumed_at is not null then
    if v_intent.material_id is null then raise exception 'UPLOAD_UNKNOWN'; end if;
    return jsonb_build_object('material_id', v_intent.material_id, 'status', 'pending_review');
  end if;
  if v_intent.expires_at < now() then raise exception 'UPLOAD_EXPIRED'; end if;
  if p_size is distinct from v_intent.declared_bytes then raise exception 'FILE_SIZE'; end if;
  -- Permission may have been withdrawn since the upload began.
  if not coalesce(private.user_can_upload(p_user), false) then
    raise exception 'NOT_ALLOWED';
  end if;
  m := v_intent.metadata;
  perform private.check_upload_metadata(p_user, m);
  v_practice := m ->> 'material_type' in ('model_paper', 'mock_test');
  select account_type = 'admin' into v_admin from public.profiles where id = p_user;

  insert into public.materials (id, slug, title, description, material_type, university_id,
    college_id, subject_id, semester, exam_year, exam_session, paper_code, provenance_status,
    provenance_note, uploader_id, uploader_display, object_key, mime_type, file_size_bytes,
    file_etag, status)
  values (v_id,
    btrim(left(btrim(regexp_replace(lower(m ->> 'title'), '[^a-z0-9]+', '-', 'g'), '-'), 60)
      || '-' || left(v_id::text, 8), '-'),
    btrim(m ->> 'title'), nullif(btrim(m ->> 'description'), ''), m ->> 'material_type',
    (m ->> 'university_id')::uuid, (m ->> 'college_id')::uuid, (m ->> 'subject_id')::uuid,
    (m ->> 'semester')::smallint, (m ->> 'exam_year')::smallint,
    nullif(btrim(m ->> 'exam_session'), ''), nullif(btrim(m ->> 'paper_code'), ''),
    case when v_practice then 'team_created' else 'unverified' end,
    nullif(btrim(m ->> 'provenance_note'), ''), p_user,
    case when v_admin then private.setting('team_label') #>> '{}'
      else (select display_name from public.profiles where id = p_user) end,
    v_intent.object_key, v_intent.content_type, p_size, p_etag, 'pending_review');
  update public.upload_intents set consumed_at = now(), material_id = v_id where id = p_upload;
  return jsonb_build_object('material_id', v_id, 'status', 'pending_review');
end $$;

-- Issues permission for one download. Repeating the same intent does not use up the limit.
create function public.service_prepare_download(p_user uuid, p_material uuid, p_intent uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_material public.materials;
  v_known public.material_download_events;
begin
  perform 1 from public.profiles where id = p_user and account_status = 'active' for update;
  if not found then raise exception 'NOT_ALLOWED'; end if;
  select * into v_material from public.materials where id = p_material and status = 'published';
  if v_material.id is null then raise exception 'MATERIAL_UNAVAILABLE'; end if;
  select * into v_known from public.material_download_events
  where user_id = p_user and intent_id = p_intent;
  if v_known.id is not null and v_known.material_id <> p_material then
    raise exception 'DETAILS_INVALID';
  end if;
  if v_known.id is null then
    if (select count(*) from public.material_download_events
        where user_id = p_user and created_at > now() - interval '1 hour')
      >= (private.setting('downloads_per_hour'))::int then
      raise exception 'RATE_LIMITED';
    end if;
    insert into public.material_download_events (user_id, material_id, intent_id)
    values (p_user, p_material, p_intent);
  end if;
  return jsonb_build_object('object_key', v_material.object_key, 'etag', v_material.file_etag,
    'file_name', v_material.slug || '.pdf',
    'ad_required', (private.setting('ad_gate_enabled'))::boolean);
end $$;

-- "Download started". One person adds at most one to a material's count per day,
-- however many times they retry.
create function public.service_download_started(p_user uuid, p_intent uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_event public.material_download_events;
begin
  perform 1 from public.profiles where id = p_user for update;
  update public.material_download_events set status = 'started'
  where user_id = p_user and intent_id = p_intent and status = 'authorized'
  returning * into v_event;
  if v_event.id is null then return; end if;
  if not exists (select 1 from public.material_download_events
    where user_id = p_user and material_id = v_event.material_id and counted
      and created_at > now() - interval '1 day') then
    update public.material_download_events set counted = true where id = v_event.id;
    update public.materials set download_count = download_count + 1
    where id = v_event.material_id;
  end if;
end $$;

create function public.service_admin_file(p_user uuid, p_material uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles
    where id = p_user and account_type = 'admin' and account_status = 'active') then
    raise exception 'NOT_ALLOWED';
  end if;
  return (select jsonb_build_object('object_key', object_key, 'etag', file_etag,
    'file_name', slug || '.pdf') from public.materials where id = p_material);
end $$;

create function public.my_submissions() returns table (
  id uuid, slug text, title text, material_type text, status text, review_reason text,
  review_note text, created_at timestamptz, download_count bigint)
language sql stable security definer set search_path = '' as $$
  select id, slug, title, material_type, status, review_reason, review_note, created_at,
    download_count
  from public.materials where uploader_id = (select auth.uid())
  order by created_at desc limit 100;
$$;

create function public.review_queue() returns table (
  id uuid, title text, description text, material_type text, subject_name text,
  college_name text, university_name text, semester smallint, exam_year smallint,
  exam_session text, paper_code text, provenance_note text, uploader_display text,
  file_size_bytes bigint, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'NOT_ALLOWED'; end if;
  return query
  select m.id, m.title, m.description, m.material_type, s.name, c.name, u.name, m.semester,
    m.exam_year, m.exam_session, m.paper_code, m.provenance_note, m.uploader_display,
    m.file_size_bytes, m.created_at
  from public.materials m
  join public.subjects s on s.id = m.subject_id
  join public.universities u on u.id = m.university_id
  left join public.colleges c on c.id = m.college_id
  where m.status = 'pending_review' order by m.created_at limit 50;
end $$;

create function public.review_material(
  p_material uuid, p_decision text, p_reason text default null, p_note text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_old text;
  v_new text;
  v_note text := nullif(btrim(p_note), '');
begin
  if not private.is_admin() then raise exception 'NOT_ALLOWED'; end if;
  select status into v_old from public.materials where id = p_material for update;
  v_new := case
    when p_decision = 'approve' and v_old = 'pending_review' then 'published'
    when p_decision = 'reject' and v_old = 'pending_review' then 'rejected'
    when p_decision = 'hide' and v_old = 'published' then 'hidden'
    when p_decision = 'restore' and v_old = 'hidden' then 'published'
  end;
  -- Also stops a second admin from overwriting a decision already made.
  if v_new is null then raise exception 'ALREADY_REVIEWED'; end if;
  if p_decision in ('reject', 'hide') and p_reason is null then
    raise exception 'REASON_REQUIRED';
  end if;
  update public.materials set status = v_new, reviewed_by = auth.uid(), reviewed_at = now(),
    review_reason = case when p_decision in ('reject', 'hide') then p_reason end,
    review_note = left(v_note, 500),
    published_at = case when v_new = 'published' then coalesce(published_at, now())
      else published_at end
  where id = p_material;
  insert into public.admin_audit_log (admin_id, action, target_type, target_id, metadata)
  values (auth.uid(), 'material.' || p_decision, 'material', p_material,
    jsonb_build_object('from', v_old, 'to', v_new, 'reason', p_reason));
end $$;

revoke execute on all functions in schema private from public;
revoke execute on all functions in schema public from public;
revoke execute on function public.service_begin_upload, public.service_get_upload,
  public.service_finish_upload, public.service_prepare_download,
  public.service_download_started, public.service_admin_file from anon, authenticated;
grant execute on function public.service_begin_upload, public.service_get_upload,
  public.service_finish_upload, public.service_prepare_download,
  public.service_download_started, public.service_admin_file to service_role;
revoke execute on function public.my_upload_options, public.my_submissions, public.review_queue,
  public.review_material from anon;
grant execute on function public.my_upload_options, public.my_submissions, public.review_queue,
  public.review_material to authenticated;
