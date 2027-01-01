-- Phase 5: admin panel and moderation.
-- Every admin function starts with private.require_admin() and every change ends in private.audit().

alter table public.profiles add column status_reason text check (char_length(status_reason) <= 500);

create table public.user_status_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  old_status text not null,
  new_status text not null,
  reason text,
  changed_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.user_status_history (user_id, created_at desc);

create table public.contributor_applications (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  reason text not null check (char_length(btrim(reason)) between 20 and 1000),
  sample_reference text check (char_length(sample_reference) <= 300),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  review_note text check (char_length(review_note) <= 500),
  created_at timestamptz not null default now()
);
create unique index one_pending_application on public.contributor_applications (student_id)
  where status = 'pending';
create table public.contributor_application_subjects (
  application_id uuid not null references public.contributor_applications (id) on delete cascade,
  subject_id uuid not null references public.subjects (id),
  primary key (application_id, subject_id)
);

create table public.material_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  material_id uuid not null references public.materials (id) on delete cascade,
  reason_code text not null check (reason_code in ('wrong_details', 'duplicate', 'unreadable',
    'no_permission', 'personal_information', 'misleading', 'other')),
  details text check (char_length(details) <= 1000),
  status text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  review_note text check (char_length(review_note) <= 500),
  created_at timestamptz not null default now()
);
create unique index one_open_report on public.material_reports (reporter_id, material_id)
  where status = 'open';
create index on public.material_reports (status, created_at);

alter table public.user_status_history enable row level security;
alter table public.contributor_applications enable row level security;
alter table public.contributor_application_subjects enable row level security;
alter table public.material_reports enable row level security;
revoke all on public.user_status_history, public.contributor_applications,
  public.contributor_application_subjects, public.material_reports from anon, authenticated;

create function private.require_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'NOT_ALLOWED'; end if;
end $$;

create function private.audit(p_action text, p_type text, p_id uuid, p_metadata jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.admin_audit_log (admin_id, action, target_type, target_id, metadata, created_at)
  -- The exact moment, so two entries from one change still have an order.
  values (auth.uid(), p_action, p_type, p_id, jsonb_strip_nulls(p_metadata), clock_timestamp());
$$;

-- People asking for something -------------------------------------------------

create function public.apply_to_contribute(
  p_reason text, p_subjects uuid[], p_sample text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_id uuid;
begin
  perform 1 from public.profiles
  where id = v_user and account_type = 'student' and account_status = 'active' for update;
  if not found or private.user_can_upload(v_user) then raise exception 'NOT_ALLOWED'; end if;
  if exists (select 1 from public.contributor_applications where student_id = v_user
      and (status = 'pending'
        or (status = 'rejected' and reviewed_at > now() - interval '7 days'))) then
    raise exception 'ALREADY_APPLIED';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 20 and 1000
    or char_length(coalesce(p_sample, '')) > 300
    or coalesce(cardinality(p_subjects), 0) not between 1 and 10 then
    raise exception 'DETAILS_INVALID';
  end if;
  if exists (select 1 from unnest(p_subjects) s(id)
      where not exists (select 1 from public.subjects x where x.id = s.id and x.status = 'active'))
  then raise exception 'SUBJECT_INVALID'; end if;
  insert into public.contributor_applications (student_id, reason, sample_reference)
  values (v_user, btrim(p_reason), nullif(btrim(p_sample), '')) returning id into v_id;
  insert into public.contributor_application_subjects
  select distinct v_id, s from unnest(p_subjects) s;
end $$;

create function public.my_application() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('status', status, 'review_note', review_note,
    'created_at', created_at,
    'can_apply_again', status <> 'pending' and coalesce(reviewed_at, created_at)
      <= now() - interval '7 days')
  from public.contributor_applications where student_id = (select auth.uid())
  order by created_at desc limit 1;
$$;

create function public.report_material(
  p_material uuid, p_reason text, p_details text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  perform 1 from public.profiles where id = v_user and account_status = 'active' for update;
  if not found then raise exception 'NOT_ALLOWED'; end if;
  if not exists (select 1 from public.materials where id = p_material and status = 'published') then
    raise exception 'MATERIAL_UNAVAILABLE';
  end if;
  if (select count(*) from public.material_reports
      where reporter_id = v_user and created_at > now() - interval '1 day') >= 10 then
    raise exception 'RATE_LIMITED';
  end if;
  if p_reason is null or char_length(coalesce(p_details, '')) > 1000 then
    raise exception 'DETAILS_INVALID';
  end if;
  insert into public.material_reports (reporter_id, material_id, reason_code, details)
  values (v_user, p_material, p_reason, nullif(btrim(p_details), ''))
  on conflict (reporter_id, material_id) where status = 'open' do nothing;
exception when check_violation then
  raise exception 'DETAILS_INVALID';
end $$;

-- Overview -------------------------------------------------------------------

create function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'pending_review', (select count(*) from public.materials where status = 'pending_review'),
    'teachers_waiting', (select count(*) from public.teacher_profiles t
      join public.profiles p on p.id = t.user_id
      where t.activation_status = 'pending_activation' and p.account_status = 'active'),
    'applications', (select count(*) from public.contributor_applications where status = 'pending'),
    'reports', (select count(*) from public.material_reports where status = 'open'),
    'published', (select count(*) from public.materials where status = 'published'),
    'contributors', (select count(*) from public.user_capabilities c
      join public.profiles p on p.id = c.user_id
      where c.revoked_at is null and p.account_status = 'active'),
    'storage_bytes', (select coalesce(sum(file_size_bytes), 0) from public.materials));
end $$;

-- People ---------------------------------------------------------------------

create function private.mask_email(p_email text) returns text
language sql immutable set search_path = '' as $$
  select left(p_email, 1) || '•••@' || split_part(p_email, '@', 2);
$$;

-- An email only matches when typed in full, so the list cannot be used to harvest addresses.
create function public.admin_users(p_query text default null, p_filter text default 'all')
returns table (id uuid, display_name text, email text, account_type text, account_status text,
  activation_status text, is_verified boolean, can_upload boolean, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_query text := nullif(lower(btrim(p_query)), '');
begin
  perform private.require_admin();
  return query
  select p.id, p.display_name, private.mask_email(u.email::text), p.account_type,
    p.account_status, t.activation_status, p.is_verified, private.user_can_upload(p.id),
    p.created_at
  from public.profiles p
  join auth.users u on u.id = p.id
  left join public.teacher_profiles t on t.user_id = p.id
  where (v_query is null or position(v_query in lower(p.display_name)) > 0
      or lower(u.email::text) = v_query or p.id::text = v_query)
    and case p_filter
      when 'teachers_waiting' then t.activation_status = 'pending_activation'
        and p.account_status = 'active'
      when 'teachers' then p.account_type = 'teacher'
      when 'uploaders' then private.user_can_upload(p.id)
      when 'suspended' then p.account_status = 'suspended'
      when 'admins' then p.account_type = 'admin'
      else true end
  order by case when p_filter = 'teachers_waiting' then p.created_at end, p.created_at desc
  limit 50;
end $$;

create function public.admin_user(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return (select jsonb_build_object(
    'id', p.id, 'display_name', p.display_name, 'email', private.mask_email(u.email::text),
    'bio', p.bio, 'account_type', p.account_type, 'account_status', p.account_status,
    'status_reason', p.status_reason, 'is_verified', p.is_verified, 'created_at', p.created_at,
    'can_upload', private.user_can_upload(p.id),
    'activation_status', t.activation_status, 'professional_bio', t.professional_bio,
    'semester', s.semester,
    'places', coalesce((select jsonb_agg(x.place order by x.place) from (
      select un.name || coalesce(', ' || coalesce(c.name, ts.college_other), '')
        || ': ' || string_agg(sb.name, ', ' order by sb.name) as place
      from public.teacher_subjects ts
      join public.universities un on un.id = ts.university_id
      join public.subjects sb on sb.id = ts.subject_id
      left join public.colleges c on c.id = ts.college_id
      where ts.teacher_id = p.id group by un.name, c.name, ts.college_other
      union all
      select un.name || coalesce(', ' || coalesce(c.name, s.college_other), '')
      from public.universities un left join public.colleges c on c.id = s.college_id
      where un.id = s.university_id) x), '[]'),
    'uploads', (select count(*) from public.materials where uploader_id = p.id),
    'history', coalesce((select jsonb_agg(jsonb_build_object('status', h.new_status,
        'reason', h.reason, 'at', h.created_at) order by h.created_at desc)
      from public.user_status_history h where h.user_id = p.id), '[]'))
  from public.profiles p
  join auth.users u on u.id = p.id
  left join public.teacher_profiles t on t.user_id = p.id
  left join public.student_academic_profiles s on s.user_id = p.id
  where p.id = p_user);
end $$;

-- One door for every change to a person: activate, deactivate, verify, unverify,
-- grant_upload, revoke_upload, suspend, unsuspend.
create function public.admin_change_user(p_user uuid, p_change text, p_reason text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.profiles;
  v_teacher public.teacher_profiles;
  v_reason text := nullif(left(btrim(p_reason), 500), '');
begin
  perform private.require_admin();
  select * into v from public.profiles where id = p_user for update;
  if v.id is null then raise exception 'USER_UNKNOWN'; end if;
  if v.id = auth.uid() then raise exception 'NOT_YOURSELF'; end if;
  select * into v_teacher from public.teacher_profiles where user_id = p_user for update;
  if v_reason is null
    and p_change in ('deactivate', 'unverify', 'revoke_upload', 'suspend') then
    raise exception 'REASON_REQUIRED';
  end if;

  if p_change in ('activate', 'deactivate') and v_teacher.user_id is not null then
    update public.teacher_profiles set
      activation_status = case p_change when 'activate' then 'active' else 'inactive' end,
      activated_by = case p_change when 'activate' then auth.uid() else activated_by end,
      activated_at = case p_change when 'activate' then now() else activated_at end
    where user_id = p_user;
  elsif p_change in ('verify', 'unverify') and v.account_type in ('student', 'teacher') then
    -- The tick means "we checked this contributor", so only people who can upload may get it.
    if p_change = 'verify' and not private.user_can_upload(p_user) then
      raise exception 'CHANGE_NOT_POSSIBLE';
    end if;
    update public.profiles set is_verified = p_change = 'verify' where id = p_user;
    update public.teacher_profiles set
      verification_status = case p_change when 'verify' then 'verified' else 'revoked' end,
      verified_by = case p_change when 'verify' then auth.uid() else verified_by end,
      verified_at = case p_change when 'verify' then now() else verified_at end
    where user_id = p_user;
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

create function public.admin_applications() returns table (id uuid, student_id uuid,
  display_name text, reason text, sample_reference text, subjects text[], created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return query
  select a.id, a.student_id, p.display_name, a.reason, a.sample_reference,
    array(select s.name from public.contributor_application_subjects x
      join public.subjects s on s.id = x.subject_id
      where x.application_id = a.id order by s.name),
    a.created_at
  from public.contributor_applications a join public.profiles p on p.id = a.student_id
  where a.status = 'pending' order by a.created_at limit 50;
end $$;

create function public.admin_review_application(
  p_application uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_student uuid;
  v_note text := nullif(left(btrim(p_note), 500), '');
begin
  perform private.require_admin();
  if p_approve is null then raise exception 'DETAILS_INVALID'; end if;
  if not p_approve and v_note is null then raise exception 'REASON_REQUIRED'; end if;
  update public.contributor_applications set
    status = case when p_approve then 'approved' else 'rejected' end,
    reviewed_by = auth.uid(), reviewed_at = now(), review_note = v_note
  where id = p_application and status = 'pending' returning student_id into v_student;
  if v_student is null then raise exception 'ALREADY_REVIEWED'; end if;
  if p_approve then
    perform public.admin_change_user(v_student, 'grant_upload', v_note);
  end if;
  perform private.audit(case when p_approve then 'application.approve' else 'application.reject' end,
    'application', p_application, jsonb_build_object('user', v_student, 'reason', v_note));
end $$;

-- Material -------------------------------------------------------------------

create or replace function public.review_material(
  p_material uuid, p_decision text, p_reason text default null, p_note text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_old text;
  v_new text;
  v_title text;
begin
  perform private.require_admin();
  select status, title into v_old, v_title from public.materials where id = p_material for update;
  v_new := case
    when p_decision = 'approve' and v_old = 'pending_review' then 'published'
    when p_decision = 'reject' and v_old = 'pending_review' then 'rejected'
    when p_decision = 'hide' and v_old = 'published' then 'hidden'
    when p_decision = 'restore' and v_old in ('hidden', 'removed') then 'published'
    when p_decision = 'remove' and v_old in ('published', 'hidden') then 'removed'
  end;
  -- Also stops a second admin from overwriting a decision already made.
  if v_new is null then raise exception 'ALREADY_REVIEWED'; end if;
  if p_decision in ('reject', 'hide', 'remove') and p_reason is null then
    raise exception 'REASON_REQUIRED';
  end if;
  update public.materials set status = v_new, reviewed_by = auth.uid(), reviewed_at = now(),
    review_reason = case when p_decision in ('reject', 'hide', 'remove') then p_reason end,
    review_note = nullif(left(btrim(p_note), 500), ''),
    published_at = case when v_new = 'published' then coalesce(published_at, now())
      else published_at end
  where id = p_material;
  perform private.audit('material.' || p_decision, 'material', p_material,
    jsonb_build_object('name', v_title, 'from', v_old, 'to', v_new, 'reason', p_reason));
end $$;

create function public.admin_materials(p_query text default null, p_status text default null)
returns table (id uuid, slug text, title text, description text, material_type text, status text,
  university_id uuid, college_id uuid, subject_id uuid, subject_name text, university_name text,
  semester smallint, exam_year smallint, exam_session text, paper_code text,
  provenance_status text, uploader_display text, review_reason text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_query text := nullif(lower(btrim(p_query)), '');
begin
  perform private.require_admin();
  return query
  select m.id, m.slug, m.title, m.description, m.material_type, m.status, m.university_id,
    m.college_id, m.subject_id, s.name, u.name, m.semester, m.exam_year, m.exam_session,
    m.paper_code, m.provenance_status, m.uploader_display, m.review_reason, m.created_at
  from public.materials m
  join public.subjects s on s.id = m.subject_id
  join public.universities u on u.id = m.university_id
  where (p_status is null or m.status = p_status)
    and (v_query is null or not exists (
      select 1 from unnest(regexp_split_to_array(v_query, '\s+')) w(word)
      where position(w.word in lower(m.title || ' ' || s.name || ' ' || u.name)) = 0))
  order by m.created_at desc, m.id limit 50;
end $$;

create function public.admin_update_material(p_material uuid, p_changes jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_before public.materials;
  v_after public.materials;
  v_changed jsonb;
begin
  perform private.require_admin();
  select * into v_before from public.materials where id = p_material for update;
  if v_before.id is null then raise exception 'MATERIAL_UNAVAILABLE'; end if;
  if char_length(btrim(coalesce(p_changes ->> 'title', ''))) not between 3 and 200 then
    raise exception 'DETAILS_INVALID';
  end if;
  -- An inactive place or subject may stay on old material, but cannot be newly chosen.
  if (p_changes ->> 'university_id')::uuid is distinct from v_before.university_id
    or (p_changes ->> 'college_id')::uuid is distinct from v_before.college_id then
    perform private.check_place(
      (p_changes ->> 'university_id')::uuid, (p_changes ->> 'college_id')::uuid, null);
  end if;
  if (p_changes ->> 'subject_id')::uuid is distinct from v_before.subject_id
    and not exists (select 1 from public.subjects
      where id = (p_changes ->> 'subject_id')::uuid and status = 'active') then
    raise exception 'SUBJECT_INVALID';
  end if;
  update public.materials set
    title = btrim(p_changes ->> 'title'),
    description = nullif(btrim(p_changes ->> 'description'), ''),
    university_id = (p_changes ->> 'university_id')::uuid,
    college_id = (p_changes ->> 'college_id')::uuid,
    subject_id = (p_changes ->> 'subject_id')::uuid,
    semester = (p_changes ->> 'semester')::smallint,
    exam_year = (p_changes ->> 'exam_year')::smallint,
    exam_session = nullif(btrim(p_changes ->> 'exam_session'), ''),
    paper_code = nullif(btrim(p_changes ->> 'paper_code'), ''),
    provenance_status = case when provenance_status = 'team_created' then provenance_status
      when (p_changes ->> 'source_checked')::boolean then 'source_checked' else 'unverified' end
  where id = p_material returning * into v_after;
  select jsonb_object_agg(a.key, jsonb_build_object('from', b.value, 'to', a.value)) into v_changed
  from jsonb_each(to_jsonb(v_after)) a join jsonb_each(to_jsonb(v_before)) b using (key)
  where a.value is distinct from b.value and a.key not in ('updated_at', 'search_text');
  if v_changed is not null then
    perform private.audit('material.edit', 'material', p_material,
      jsonb_build_object('name', v_after.title, 'changes', v_changed));
  end if;
exception
  when check_violation or invalid_text_representation or not_null_violation
    or numeric_value_out_of_range or foreign_key_violation then
    raise exception 'DETAILS_INVALID';
end $$;

create function public.admin_reports() returns table (id uuid, material_id uuid, slug text,
  title text, material_type text, reason_code text, details text, reporter text,
  open_reports bigint, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  -- Privacy and permission problems first, then the oldest.
  return query
  select r.id, m.id, m.slug, m.title, m.material_type, r.reason_code, r.details, p.display_name,
    count(*) over (partition by r.material_id), r.created_at
  from public.material_reports r
  join public.materials m on m.id = r.material_id
  join public.profiles p on p.id = r.reporter_id
  where r.status = 'open'
  order by r.reason_code not in ('personal_information', 'no_permission'), r.created_at limit 50;
end $$;

-- Hiding answers every open report on that material at once.
create function public.admin_resolve_report(
  p_report uuid, p_hide boolean, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.material_reports;
  v_note text := nullif(left(btrim(p_note), 500), '');
begin
  perform private.require_admin();
  if p_hide is null then raise exception 'DETAILS_INVALID'; end if;
  select * into v from public.material_reports where id = p_report and status = 'open' for update;
  if v.id is null then raise exception 'ALREADY_REVIEWED'; end if;
  if p_hide then
    if exists (select 1 from public.materials where id = v.material_id and status = 'published')
    then
      perform public.review_material(v.material_id, 'hide',
        case v.reason_code when 'misleading' then 'other' else v.reason_code end, v_note);
    end if;
    update public.material_reports set status = 'actioned', reviewed_by = auth.uid(),
      reviewed_at = now(), review_note = v_note
    where material_id = v.material_id and status = 'open';
  else
    update public.material_reports set status = 'dismissed', reviewed_by = auth.uid(),
      reviewed_at = now(), review_note = v_note
    where id = p_report;
  end if;
  perform private.audit(case when p_hide then 'report.action' else 'report.dismiss' end, 'report',
    p_report, jsonb_build_object('material', v.material_id, 'reason', v_note));
end $$;

-- Lists of universities, colleges and subjects ----------------------------------

create function private.free_slug(p_name text, p_table text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_base text := btrim(left(btrim(regexp_replace(lower(p_name), '[^a-z0-9]+', '-', 'g'), '-'), 80), '-');
  v_slug text;
  v_taken boolean;
begin
  if v_base = '' then v_base := 'item'; end if;
  v_slug := v_base;
  for n in 2..50 loop
    execute format('select exists (select 1 from public.%I where slug = $1)', p_table)
      into v_taken using v_slug;
    exit when not v_taken;
    v_slug := v_base || '-' || n;
  end loop;
  return v_slug;
end $$;

-- Nothing is ever deleted here: an unused entry is made inactive, so old material keeps its label.
create function public.admin_save_entry(p_kind text, p_id uuid, p_name text, p_active boolean,
  p_aliases text[] default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_table text := case p_kind when 'university' then 'universities' when 'college' then 'colleges'
    when 'subject' then 'subjects' end;
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_status text := case when p_active then 'active' else 'inactive' end;
  v_old jsonb;
  v_id uuid := p_id;
begin
  perform private.require_admin();
  if v_table is null or p_active is null or char_length(v_name) not between 2 and 120 then
    raise exception 'DETAILS_INVALID';
  end if;
  execute format('select to_jsonb(t) from public.%I t where id = $1', v_table)
    into v_old using p_id;
  if p_id is not null and v_old is null then raise exception 'DETAILS_INVALID'; end if;
  if v_name is distinct from v_old ->> 'name' then
    execute format('select true from public.%I where lower(name) = lower($1)
      and id is distinct from $2 limit 1', v_table) into p_active using v_name, p_id;
    if p_active then raise exception 'NAME_TAKEN'; end if;
  end if;
  if p_id is not null then
    execute format('update public.%I set name = $1, status = $2 where id = $3', v_table)
      using v_name, v_status, p_id;
  elsif p_kind = 'subject' then
    insert into public.subjects (name, status) values (v_name, v_status) returning id into v_id;
  else
    execute format('insert into public.%I (name, slug, status) values ($1, $2, $3) returning id',
      v_table) into v_id using v_name, private.free_slug(v_name, v_table), v_status;
  end if;
  if p_kind = 'college' and p_aliases is not null then
    update public.colleges set aliases = array(
      select distinct btrim(a) from unnest(p_aliases) a
      where char_length(btrim(a)) between 2 and 120 limit 20)
    where id = v_id;
  end if;
  -- Material keeps a copy of these names for searching. Touching it makes a fresh copy.
  if p_id is not null then
    execute format('update public.materials set title = title where %I = $1', p_kind || '_id')
      using p_id;
  end if;
  perform private.audit(case when p_id is null then 'list.add' else 'list.edit' end, p_kind, v_id,
    jsonb_build_object('name', v_name, 'before', v_old ->> 'name', 'status', v_status,
      'status_before', v_old ->> 'status'));
  return v_id;
end $$;

create function public.admin_set_link(p_college uuid, p_university uuid, p_linked boolean,
  p_source text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_source text := nullif(left(btrim(p_source), 300), '');
begin
  perform private.require_admin();
  if p_linked then
    -- The data has gaps, so a new link has to say where it was learnt.
    if v_source is null then raise exception 'SOURCE_REQUIRED'; end if;
    perform private.check_place(p_university, p_college, null);
    if p_college is null then raise exception 'COLLEGE_INVALID'; end if;
    insert into public.college_university_mappings
      (college_id, university_id, relationship, source_note, is_default)
    values (p_college, p_university, 'affiliated_college', v_source, not exists (
      select 1 from public.college_university_mappings
      where college_id = p_college and is_default and valid_to is null))
    on conflict (college_id, university_id, relationship)
    do update set valid_to = null, source_note = excluded.source_note,
      is_default = excluded.is_default or college_university_mappings.is_default;
  else
    update public.college_university_mappings
    set valid_to = greatest(current_date - 1, valid_from), is_default = false
    where college_id = p_college and university_id = p_university
      and relationship <> 'legacy_cohort_affiliation'
      and (valid_to is null or valid_to >= current_date);
    if not found then raise exception 'CHANGE_NOT_POSSIBLE'; end if;
  end if;
  perform private.audit(case when p_linked then 'link.add' else 'link.end' end, 'college',
    p_college, jsonb_build_object('university', (select name from public.universities
      where id = p_university), 'name', (select name from public.colleges where id = p_college),
      'reason', v_source));
end $$;

create function public.admin_audit(p_before timestamptz default null) returns table (id uuid,
  admin text, action text, target_type text, target_id uuid, metadata jsonb, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return query
  select l.id, p.display_name, l.action, l.target_type, l.target_id, l.metadata, l.created_at
  from public.admin_audit_log l left join public.profiles p on p.id = l.admin_id
  where p_before is null or l.created_at < p_before
  order by l.created_at desc limit 50;
end $$;

revoke execute on all functions in schema private from public;
do $$
declare
  f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and (p.proname like 'admin\_%'
      or p.proname in ('apply_to_contribute', 'my_application', 'report_material'))
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- These joined the lists with the visitor's own access, which hides retired entries, so
-- retiring a subject would have hidden its material too. Both functions return published
-- material only and no private columns, so they can read the lists with full access.
alter function public.search_materials security definer;
alter function public.material_by_slug security definer;
