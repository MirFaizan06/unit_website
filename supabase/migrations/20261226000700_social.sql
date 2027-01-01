-- Phase 7: public profiles, following, blocking, likes, sharing, notifications and badges.
-- There are no comments and no messages: nothing here lets one member write text to another.

-- Other people are now only ever read through the functions below, which respect blocks and
-- return a short list of fields. Reading rows directly is left to their owner and admins.
drop policy read_own_public_or_admin on public.profiles;
create policy read_own_or_admin on public.profiles for select
  using (id = (select auth.uid()) or (select private.is_admin()));
revoke select on public.profiles from anon;

create table public.follows (
  follower_id uuid not null references public.profiles (id) on delete cascade,
  following_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);
create index on public.follows (following_id);
create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index on public.blocks (blocked_id);
create table public.material_likes (
  user_id uuid not null references public.profiles (id) on delete cascade,
  material_id uuid not null references public.materials (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, material_id)
);
create index on public.material_likes (material_id);
-- Sending the same material to the same person again changes nothing and counts once.
create table public.material_shares (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  material_id uuid not null references public.materials (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (sender_id, recipient_id, material_id),
  check (sender_id <> recipient_id)
);
create index on public.material_shares (material_id);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete cascade,
  type text not null check (type in ('request_fulfilled', 'request_rejected',
    'application_approved', 'application_rejected', 'teacher_activated', 'teacher_deactivated',
    'material_published', 'material_rejected', 'material_taken_down', 'material_shared',
    'badge_earned')),
  entity_id uuid,
  read_at timestamptz,
  created_at timestamptz not null default clock_timestamp()
);
create index on public.notifications (recipient_id, created_at desc, id desc);

-- One row for everybody, instead of one notification for each person.
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  text_en text not null check (char_length(btrim(text_en)) between 3 and 500),
  text_ur text check (char_length(btrim(text_ur)) between 3 and 500),
  active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default clock_timestamp()
);
create table public.announcement_reads (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  seen_at timestamptz not null
);

create table public.badge_definitions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  criteria_type text not null check (criteria_type in ('published', 'published_clean',
    'active_days', 'requests_helped')),
  threshold int not null check (threshold between 1 and 10000),
  active boolean not null default true,
  sort_order smallint not null
);
insert into public.badge_definitions (code, criteria_type, threshold, sort_order) values
  ('first_contribution', 'published', 1, 1),
  ('helpful_contributor', 'published', 25, 2),
  ('trusted_contributor', 'published_clean', 50, 3),
  ('dedicated_learner', 'active_days', 100, 4),
  ('community_supporter', 'requests_helped', 25, 5);
create table public.user_badges (
  user_id uuid not null references public.profiles (id) on delete cascade,
  badge_id uuid not null references public.badge_definitions (id),
  awarded_at timestamptz not null default now(),
  primary key (user_id, badge_id)
);
create table public.user_active_days (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  primary key (user_id, day)
);

do $$
declare
  t text;
begin
  foreach t in array array['follows', 'blocks', 'material_likes', 'material_shares',
    'notifications', 'announcements', 'announcement_reads', 'badge_definitions', 'user_badges',
    'user_active_days']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- Who can see whom ----------------------------------------------------------------

create function private.is_blocked(p_a uuid, p_b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.blocks
    where (blocker_id = p_a and blocked_id = p_b) or (blocker_id = p_b and blocked_id = p_a));
$$;
-- Private unless the person chose otherwise. A block hides both people from each other.
create function private.can_see(p_viewer uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_viewer = p_user or (
    exists (select 1 from public.profiles where id = p_user and is_public
      and account_status = 'active' and account_type is not null)
    and not private.is_blocked(p_viewer, p_user));
$$;

create function private.person_card(p_viewer uuid, p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'display_name', p.display_name,
    'account_type', p.account_type, 'is_verified', p.is_verified or p.account_type = 'admin',
    'university_name', coalesce(
      (select u.name from public.student_academic_profiles s
        join public.universities u on u.id = s.university_id where s.user_id = p.id),
      (select min(u.name) from public.teacher_subjects ts
        join public.universities u on u.id = ts.university_id where ts.teacher_id = p.id)),
    'following', exists (select 1 from public.follows
      where follower_id = p_viewer and following_id = p.id))
  from public.profiles p where p.id = p_user;
$$;

create function public.find_people(p_query text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := private.require_active();
  v_query text := lower(btrim(left(coalesce(p_query, ''), 80)));
begin
  if char_length(v_query) < 2 then return '[]'; end if;
  return coalesce((select jsonb_agg(private.person_card(v_user, x.id) order by x.display_name, x.id)
  from (select p.id, p.display_name from public.profiles p
  where p.is_public and p.id <> v_user and private.can_see(v_user, p.id)
    and position(v_query in lower(p.display_name)) > 0
  order by p.display_name, p.id limit 20) x), '[]');
end $$;

create function public.my_people(p_kind text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := private.require_active();
begin
  return coalesce((select jsonb_agg(private.person_card(v_user, x.id)
    order by x.created_at desc, x.id) from (
    select following_id as id, created_at from public.follows
      where follower_id = v_user and p_kind = 'following' and private.can_see(v_user, following_id)
    union all
    select follower_id, created_at from public.follows
      where following_id = v_user and p_kind = 'followers' and private.can_see(v_user, follower_id)
    union all
    select blocked_id, created_at from public.blocks
      where blocker_id = v_user and p_kind = 'blocked'
    order by 2 desc, 1 limit 200) x), '[]');
end $$;

create function public.person_profile(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_viewer uuid := private.require_active();
begin
  if not private.can_see(v_viewer, p_user) then return null; end if;
  return private.person_card(v_viewer, p_user) || jsonb_build_object(
    'bio', (select bio from public.profiles where id = p_user),
    'is_public', (select is_public from public.profiles where id = p_user),
    'followers', (select count(*) from public.follows f
      join public.profiles p on p.id = f.follower_id and p.account_status = 'active'
      where f.following_id = p_user),
    'following_count', (select count(*) from public.follows f
      join public.profiles p on p.id = f.following_id and p.account_status = 'active'
      where f.follower_id = p_user),
    'published', (select count(*) from public.materials m
      where m.uploader_id = p_user and m.status = 'published'
        and m.provenance_status <> 'team_created'
        and private.credited_uploader(m.uploader_id) = p_user),
    'badges', coalesce((select jsonb_agg(jsonb_build_object('code', d.code,
        'threshold', d.threshold, 'awarded_at', b.awarded_at) order by d.sort_order)
      from public.user_badges b join public.badge_definitions d on d.id = b.badge_id
      where b.user_id = p_user), '[]'));
end $$;

-- Admin uploads appear under the team's name, so they are never traced to a person.
create function private.credited_uploader(p_uploader uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.profiles where id = p_uploader and account_type <> 'admin';
$$;

-- Material from one person, or (without one) from everyone the viewer follows.
create function public.people_materials(p_user uuid default null,
  p_after_at timestamptz default null, p_after_id uuid default null)
returns table (id uuid, slug text, title text, material_type text, semester smallint,
  exam_year smallint, exam_session text, subject_name text, college_name text,
  university_name text, uploader_display text, download_count bigint, cursor_at text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_viewer uuid := private.require_active();
begin
  return query
  select m.id, m.slug, m.title, m.material_type, m.semester, m.exam_year, m.exam_session,
    s.name, c.name, u.name, m.uploader_display, m.download_count, m.published_at::text
  from public.materials m
  join public.subjects s on s.id = m.subject_id
  join public.universities u on u.id = m.university_id
  left join public.colleges c on c.id = m.college_id
  where m.status = 'published' and m.provenance_status <> 'team_created'
    and m.uploader_id in (
      select p_user where p_user is not null
      union all
      select following_id from public.follows where follower_id = v_viewer and p_user is null)
    and private.credited_uploader(m.uploader_id) is not null
    and private.can_see(v_viewer, m.uploader_id)
    and (p_after_at is null or (m.published_at, m.id) < (p_after_at, p_after_id))
  order by m.published_at desc, m.id desc limit 20;
end $$;

-- Following and blocking ------------------------------------------------------------

create function public.set_following(p_user uuid, p_following boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_active();
begin
  if p_following then
    if p_user = v_user or not private.can_see(v_user, p_user) then
      raise exception 'PERSON_UNAVAILABLE';
    end if;
    perform 1 from public.profiles where id = v_user for update;
    if (select count(*) from public.follows
        where follower_id = v_user and created_at > now() - interval '1 hour') >= 60 then
      raise exception 'RATE_LIMITED';
    end if;
    insert into public.follows (follower_id, following_id) values (v_user, p_user)
    on conflict do nothing;
  else
    delete from public.follows where follower_id = v_user and following_id = p_user;
  end if;
  return coalesce(p_following, false);
end $$;

-- Blocking ends the following in both directions. The other person is not told.
create function public.set_blocked(p_user uuid, p_blocked boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_active();
begin
  if p_blocked then
    if p_user = v_user or not exists (select 1 from public.profiles where id = p_user) then
      raise exception 'PERSON_UNAVAILABLE';
    end if;
    insert into public.blocks (blocker_id, blocked_id) values (v_user, p_user)
    on conflict do nothing;
    delete from public.follows where (follower_id = v_user and following_id = p_user)
      or (follower_id = p_user and following_id = v_user);
  else
    delete from public.blocks where blocker_id = v_user and blocked_id = p_user;
  end if;
  return coalesce(p_blocked, false);
end $$;

-- Likes and shares -------------------------------------------------------------------

-- The counters follow the rows, whichever way a row appears or disappears (also when an
-- account is deleted). They change nothing that fires these triggers again.
create function private.count_reaction() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_material uuid := case tg_op when 'INSERT' then new.material_id else old.material_id end;
  v_step int := case tg_op when 'INSERT' then 1 else -1 end;
begin
  if tg_table_name = 'material_likes' then
    update public.materials set like_count = greatest(like_count + v_step, 0)
    where id = v_material;
  else
    update public.materials set share_count = greatest(share_count + v_step, 0)
    where id = v_material;
  end if;
  return null;
end $$;
create trigger count_likes after insert or delete on public.material_likes
  for each row execute function private.count_reaction();
create trigger count_shares after insert or delete on public.material_shares
  for each row execute function private.count_reaction();

create function public.set_liked(p_material uuid, p_liked boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_active();
begin
  if not exists (select 1 from public.materials where id = p_material and status = 'published'
      and uploader_id is distinct from v_user) then
    raise exception 'MATERIAL_UNAVAILABLE';
  end if;
  if p_liked then
    insert into public.material_likes (user_id, material_id) values (v_user, p_material)
    on conflict do nothing;
  else
    delete from public.material_likes where user_id = v_user and material_id = p_material;
  end if;
  return public.my_reaction(p_material);
end $$;
create function public.my_reaction(p_material uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('liked', exists (select 1 from public.material_likes
      where user_id = (select auth.uid()) and material_id = p_material),
    'like_count', m.like_count, 'own', m.uploader_id is not distinct from (select auth.uid()))
  from public.materials m where m.id = p_material and m.status = 'published';
$$;

create function public.share_material(p_material uuid, p_recipients uuid[]) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_active();
  v_sent int;
begin
  if coalesce(cardinality(p_recipients), 0) not between 1 and 10 then
    raise exception 'DETAILS_INVALID';
  end if;
  if not exists (select 1 from public.materials where id = p_material and status = 'published')
  then raise exception 'MATERIAL_UNAVAILABLE'; end if;
  if exists (select 1 from unnest(p_recipients) r(id)
      where r.id is null or r.id = v_user or not private.can_see(v_user, r.id)) then
    raise exception 'PERSON_UNAVAILABLE';
  end if;
  perform 1 from public.profiles where id = v_user for update;
  if (select count(*) from public.material_shares
      where sender_id = v_user and created_at > now() - interval '1 day')
      + cardinality(p_recipients) > 30 then
    raise exception 'RATE_LIMITED';
  end if;
  with sent as (
    insert into public.material_shares (sender_id, recipient_id, material_id)
    select distinct v_user, r.id, p_material from unnest(p_recipients) r(id)
    on conflict do nothing returning recipient_id),
  told as (
    insert into public.notifications (recipient_id, actor_id, type, entity_id)
    select recipient_id, v_user, 'material_shared', p_material from sent returning 1)
  select count(*) into v_sent from told;
  return v_sent;
end $$;

-- Badges -------------------------------------------------------------------------------

create function private.award_badges(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_published int;
  v_trouble boolean;
  v_days int;
  v_helped int;
begin
  if not exists (select 1 from public.profiles
      where id = p_user and account_type in ('student', 'teacher') and account_status = 'active')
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

-- Notifications ------------------------------------------------------------------------

create function private.notify(p_to uuid, p_type text, p_entity uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (recipient_id, type, entity_id)
  select id, p_type, p_entity from public.profiles where id = p_to;
$$;

-- These triggers watch a status change, so every present and future way of making that change
-- tells the person. They only add notifications and badges, so they cannot set each other off
-- in a circle.
create function private.on_material_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.uploader_id is not null and new.uploader_id is distinct from auth.uid() then
    if new.status = 'published' then
      perform private.notify(new.uploader_id, 'material_published', new.id);
    elsif new.status = 'rejected' then
      perform private.notify(new.uploader_id, 'material_rejected', new.id);
    elsif new.status in ('hidden', 'removed') and old.status = 'published' then
      perform private.notify(new.uploader_id, 'material_taken_down', new.id);
    end if;
  end if;
  if new.status = 'published' then perform private.award_badges(new.uploader_id); end if;
  return null;
end $$;
create trigger tell_uploader after update of status on public.materials
  for each row when (old.status is distinct from new.status)
  execute function private.on_material_status();

create function private.on_application_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('approved', 'rejected') then
    perform private.notify(new.student_id, 'application_' || new.status, new.id);
  end if;
  return null;
end $$;
create trigger tell_student after update of status on public.contributor_applications
  for each row when (old.status is distinct from new.status)
  execute function private.on_application_status();

create function private.on_teacher_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.activation_status = 'active' then
    perform private.notify(new.user_id, 'teacher_activated', null);
  elsif old.activation_status = 'active' then
    perform private.notify(new.user_id, 'teacher_deactivated', null);
  end if;
  return null;
end $$;
create trigger tell_teacher after update of activation_status on public.teacher_profiles
  for each row when (old.activation_status is distinct from new.activation_status)
  execute function private.on_teacher_status();

create function private.on_request_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('fulfilled', 'rejected') and new.resolved_by is distinct from new.requester_id
  then
    perform private.notify(new.requester_id, 'request_' || new.status, new.id);
  end if;
  if new.status = 'fulfilled' then
    perform private.award_badges(
      (select uploader_id from public.materials where id = new.fulfilled_material_id));
  end if;
  return null;
end $$;
create trigger tell_requester after update of status on public.material_requests
  for each row when (old.status is distinct from new.status)
  execute function private.on_request_status();

create function private.on_badge() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.notify(new.user_id, 'badge_earned', new.badge_id);
  return null;
end $$;
create trigger tell_owner after insert on public.user_badges
  for each row execute function private.on_badge();

-- Called when the app opens. The day is the server's, so it cannot be invented, and a day
-- counts once however often the app is opened. Returns how much is unread.
create function public.check_in() returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_active();
begin
  insert into public.user_active_days (user_id, day)
  values (v_user, (now() at time zone 'Asia/Kolkata')::date) on conflict do nothing;
  if found then perform private.award_badges(v_user); end if;
  return (select count(*) from public.notifications n where n.recipient_id = v_user
      and n.read_at is null
      and (n.actor_id is null or not private.is_blocked(v_user, n.actor_id)))
    + (select count(*) from public.announcements a where a.active
      and a.created_at > private.announcements_since(v_user));
end $$;

-- New members are not shown everything announced before they joined as unread.
create function private.announcements_since(p_user uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select coalesce((select seen_at from public.announcement_reads where user_id = p_user),
    (select created_at from public.profiles where id = p_user));
$$;

create function public.my_notifications() returns table (id uuid, type text, actor_id uuid,
  actor_name text, material_slug text, material_title text, request_title text, badge_code text,
  text_en text, text_ur text, unread boolean, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := private.require_active();
begin
  return query
  select n.id, n.type, p.id, p.display_name,
    case when m.status = 'published' then m.slug end, m.title, r.title, d.code,
    null::text, null::text, n.read_at is null, n.created_at
  from public.notifications n
  left join public.profiles p on p.id = n.actor_id
  left join public.material_requests r on n.type like 'request%' and r.id = n.entity_id
  left join public.materials m
    on (n.type like 'material%' and m.id = n.entity_id) or m.id = r.fulfilled_material_id
  left join public.badge_definitions d on n.type = 'badge_earned' and d.id = n.entity_id
  where n.recipient_id = v_user
    and (n.actor_id is null or not private.is_blocked(v_user, n.actor_id))
    -- A share of something since taken down leads nowhere.
    and (n.type <> 'material_shared' or m.status = 'published')
  union all
  select a.id, 'announcement', null, null, null, null, null, null, a.text_en, a.text_ur,
    a.created_at > private.announcements_since(v_user), a.created_at
  from public.announcements a where a.active
  order by 12 desc, 1 limit 100;
end $$;

-- Up to the newest one the person was shown, so one that arrives meanwhile stays unread.
create function public.mark_notifications_read(p_until timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_active();
  v_until timestamptz := least(p_until, clock_timestamp());
begin
  update public.notifications set read_at = now()
  where recipient_id = v_user and read_at is null and created_at <= v_until;
  insert into public.announcement_reads (user_id, seen_at) values (v_user, v_until)
  on conflict (user_id) do update set seen_at = greatest(announcement_reads.seen_at, excluded.seen_at);
end $$;

-- Admin ----------------------------------------------------------------------------------

create function public.admin_community() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'announcements', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
      select id, text_en, text_ur, active, created_at from public.announcements
      order by created_at desc limit 50) x), '[]'),
    'badges', (select jsonb_agg(jsonb_build_object('code', d.code, 'threshold', d.threshold,
        'active', d.active, 'holders',
        (select count(*) from public.user_badges b where b.badge_id = d.id)) order by d.sort_order)
      from public.badge_definitions d));
end $$;

create function public.admin_announce(p_text_en text, p_text_ur text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform private.require_admin();
  insert into public.announcements (text_en, text_ur, created_by)
  values (btrim(p_text_en), nullif(btrim(p_text_ur), ''), auth.uid()) returning id into v_id;
  perform private.audit('announcement.send', 'announcement', v_id,
    jsonb_build_object('name', left(btrim(p_text_en), 80)));
exception when check_violation or not_null_violation then raise exception 'DETAILS_INVALID';
end $$;
create function public.admin_withdraw_announcement(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_text text;
begin
  perform private.require_admin();
  update public.announcements set active = false where id = p_id and active
  returning text_en into v_text;
  if v_text is null then raise exception 'CHANGE_NOT_POSSIBLE'; end if;
  perform private.audit('announcement.withdraw', 'announcement', p_id,
    jsonb_build_object('name', left(v_text, 80)));
end $$;
-- A new threshold applies to badges earned from then on. Nobody loses one they have.
create function public.admin_save_badge(p_code text, p_threshold int, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform private.require_admin();
  update public.badge_definitions set threshold = p_threshold, active = p_active
  where code = p_code returning id into v_id;
  if v_id is null then raise exception 'DETAILS_INVALID'; end if;
  perform private.audit('badge.save', 'badge', v_id,
    jsonb_build_object('name', p_code, 'reason', p_threshold::text, 'active', p_active));
exception when check_violation or not_null_violation then raise exception 'DETAILS_INVALID';
end $$;

-- Material page and feed ------------------------------------------------------------------

-- Adds the uploader's profile when that person chose to be found, and the like count.
create or replace function public.material_by_slug(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', m.id, 'slug', m.slug, 'title', m.title, 'description', m.description,
    'material_type', m.material_type, 'semester', m.semester, 'exam_year', m.exam_year,
    'exam_session', m.exam_session, 'course_type', m.course_type, 'paper_code', m.paper_code,
    'language_code', m.language_code, 'provenance_status', m.provenance_status,
    'uploader_display', m.uploader_display, 'file_size_bytes', m.file_size_bytes,
    'page_count', m.page_count, 'published_at', m.published_at,
    'download_count', m.download_count, 'like_count', m.like_count,
    'uploader_id', case when m.provenance_status <> 'team_created' and (select auth.uid()) is not null
      and private.can_see((select auth.uid()), m.uploader_id)
      then private.credited_uploader(m.uploader_id) end,
    'subject_name', s.name, 'subject_slug', s.slug,
    'college_name', c.name, 'college_slug', c.slug,
    'university_name', u.name, 'university_slug', u.slug)
  from public.materials m
  join public.subjects s on s.id = m.subject_id
  join public.universities u on u.id = m.university_id
  left join public.colleges c on c.id = m.college_id
  where m.slug = p_slug and m.status = 'published';
$$;

create or replace function public.my_feed(p_as_of timestamptz default null, p_after_score numeric default null,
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
      and not exists (select 1 from public.material_dismissals x
        where x.user_id = v_user and x.material_id = m.id)),
  scored as (
    select matched.*,
      (case when by_subject then 35 else 0 end + case when by_semester then 25 else 0 end
        + case when by_college then 20 when by_university then 12 else 0 end
        + case when by_programme then 10 else 0 end
        + case when by_following then 12 else 0 end - case when downloaded then 15 else 0 end
        + greatest(0, 10 - extract(epoch from v_as_of - published_at) / 86400 / 9)
        )::numeric(8, 4) as points
    from matched
    -- A semester number alone says nothing about another university's course.
    where by_subject or by_college or by_university or by_programme or by_following)
  select r.id, r.slug, r.title, r.material_type, r.semester, r.exam_year, r.exam_session,
    s.name, c.name, u.name, r.uploader_display, r.download_count, r.published_at::text, r.points,
    array_remove(array[
      case when r.by_subject then 'subject' end, case when r.by_semester then 'semester' end,
      case when r.by_college then 'college' when r.by_university then 'university' end,
      case when r.by_programme then 'programme' end,
      case when r.by_following then 'following' end], null),
    v_as_of::text
  from scored r
  join public.subjects s on s.id = r.subject_id
  join public.universities u on u.id = r.university_id
  left join public.colleges c on c.id = r.college_id
  where p_after_score is null or (r.points, r.id) < (p_after_score, p_after_id)
  order by r.points desc, r.id desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
end $$;

revoke execute on all functions in schema private from public;
-- The two that row rules call, as before.
grant execute on function private.is_admin(), private.is_active_user() to anon, authenticated;
do $$
declare
  f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in ('find_people', 'my_people',
      'person_profile', 'people_materials', 'set_following', 'set_blocked', 'set_liked',
      'my_reaction', 'share_material', 'check_in', 'my_notifications', 'mark_notifications_read',
      'admin_community', 'admin_announce', 'admin_withdraw_announcement', 'admin_save_badge')
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
