-- The page that thanks contributors, limits on repeated requests, and the ad step.

-- Everyone whose material is published. It only repeats what each material already shows to
-- visitors: the name, how much, and the subjects. The id, which leads to a profile, is given
-- only to members who may open that profile.
create function public.contributors() returns jsonb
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
        and p.account_status = 'active' and p.account_type in ('student', 'teacher')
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

-- Limits on repeated requests --------------------------------------------------------

-- One row for each person and kind of request, holding the current minute only.
create table private.request_counts (
  user_id uuid not null references public.profiles (id) on delete cascade,
  action text not null,
  window_start timestamptz not null,
  hits int not null,
  primary key (user_id, action)
);

create function private.limit_requests(p_action text, p_max int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_now timestamptz := date_trunc('minute', clock_timestamp());
  v_hits int;
begin
  if v_user is null or not exists (select 1 from public.profiles where id = v_user) then return; end if;
  insert into private.request_counts as c (user_id, action, window_start, hits)
  values (v_user, p_action, v_now, 1)
  on conflict (user_id, action) do update set
    hits = case when c.window_start = v_now then c.hits + 1 else 1 end, window_start = v_now
  returning hits into v_hits;
  if v_hits > p_max then
    -- PostgREST turns PT429 into the answer "429 Too Many Requests".
    raise exception 'RATE_LIMITED' using errcode = 'PT429';
  end if;
end $$;

-- Runs before every request to the data API. It covers everything that changes something, on
-- top of the smaller daily and hourly limits of single features. Requests that only read run
-- in a read-only transaction, where nothing can be counted.
create function public.check_request() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('transaction_read_only') = 'on'
    or coalesce(current_setting('request.method', true), 'GET') in ('GET', 'HEAD', 'OPTIONS') then
    return;
  end if;
  perform private.limit_requests('change', 120);
end $$;

do $$
begin
  -- This role exists in every Supabase project, but not in the local test databases.
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    alter role authenticator set pgrst.db_pre_request = 'public.check_request';
  end if;
end $$;
notify pgrst, 'reload config';

-- Searching for people is counted, so nobody can collect every name.
create or replace function public.find_people(p_query text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_user uuid := private.require_active();
  v_query text := lower(btrim(left(coalesce(p_query, ''), 80)));
begin
  if char_length(v_query) < 2 then return '[]'; end if;
  perform private.limit_requests('find_people', 40);
  return coalesce((select jsonb_agg(private.person_card(v_user, x.id) order by x.display_name, x.id)
  from (select p.id, p.display_name from public.profiles p
  where p.is_public and p.id <> v_user and private.can_see(v_user, p.id)
    and position(v_query in lower(p.display_name)) > 0
  order by p.display_name, p.id limit 20) x), '[]');
end $$;

-- Ads --------------------------------------------------------------------------------

-- The app shows an ad only when it was built with an ad unit, so nothing changes until then.
-- Set this back to false to stop all ads at once, without building the app again.
update public.platform_settings set value = 'true' where key = 'ad_gate_enabled';

revoke execute on function private.limit_requests from public, anon, authenticated;
revoke execute on function public.contributors, public.check_request from public;
grant execute on function public.contributors to anon, authenticated;
grant execute on function public.check_request to anon, authenticated, service_role;
