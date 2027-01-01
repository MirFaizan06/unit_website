-- The home page names only the universities and colleges that have published material right now,
-- and nobody can pass for one of them by taking its name.

-- "shown" says whether the admin wants the list on the home page. The same entries are offered
-- where people browse, so they are sent either way. Two entries with the same name are one line,
-- which leads to the one with the most material.
create or replace function public.home_institutions() returns jsonb
language sql stable security definer set search_path = '' as $$
  with members as (
    select i.kind, case i.kind when 'college' then i.college_id else i.university_id end as id
    from public.institution_profiles i join public.profiles p on p.id = i.user_id
    where i.status = 'verified' and p.account_status = 'active'),
  stocked as (
    select 'university' as kind, university_id as id, count(*) as materials
      from public.materials where status = 'published' group by university_id
    union all
    select 'college', college_id, count(*) from public.materials
      where status = 'published' and college_id is not null group by college_id),
  listed as (
    select s.kind, s.id, s.materials, u.name, u.slug from stocked s
      join public.universities u on s.kind = 'university' and u.id = s.id
      where u.status = 'active' and u.on_home
    union all
    select s.kind, s.id, s.materials, c.name, c.slug from stocked s
      join public.colleges c on s.kind = 'college' and c.id = s.id
      where c.status = 'active' and c.on_home),
  entries as (
    select l.kind, min(l.name) as name, bool_or(m.id is not null) as member,
      (array_agg(l.slug order by l.materials desc, l.slug))[1] as slug
    from listed l left join members m on m.kind = l.kind and m.id = l.id
    group by l.kind, lower(l.name))
  select jsonb_build_object(
    'shown', private.setting('home_institutions') = 'true',
    'universities', coalesce(jsonb_agg(
      jsonb_build_object('name', name, 'slug', slug, 'member', member)
      order by member desc, name) filter (where kind = 'university'), '[]'),
    'colleges', coalesce(jsonb_agg(
      jsonb_build_object('name', name, 'slug', slug, 'member', member)
      order by member desc, name) filter (where kind = 'college'), '[]'))
  from entries;
$$;

-- The same list for the admin, with how much published material each entry has.
create or replace function public.admin_home_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'shown', private.setting('home_institutions') = 'true',
    'entries', coalesce((select jsonb_agg(to_jsonb(x)
      order by x.materials > 0 desc, x.name, x.id) from (
      select 'university' as kind, u.id, u.name, u.on_home, (select count(*)
          from public.materials m where m.university_id = u.id and m.status = 'published')
          as materials
        from public.universities u where u.status = 'active'
      union all
      select 'college', c.id, c.name, c.on_home, (select count(*)
          from public.materials m where m.college_id = c.id and m.status = 'published')
        from public.colleges c where c.status = 'active') x), '[]'));
end $$;

-- Names ------------------------------------------------------------------------------

-- Only a checked institution goes by the name of a university or college. And the tick says that
-- an admin checked the person behind a name, so it does not move to a new name by itself.
create function private.protect_names() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := lower(regexp_replace(btrim(new.display_name), '\s+', ' ', 'g'));
begin
  if exists (select 1 from public.institution_profiles
    where user_id = new.id and status = 'verified') then
    return new;
  end if;
  if exists (select 1 from public.universities where lower(name) = v_name)
    or exists (select 1 from public.colleges where lower(name) = v_name) then
    if new.id = auth.uid() then raise exception 'NAME_RESERVED'; end if;
    -- While signing up, or when an admin turns a registration down, nothing may fail.
    new.display_name := 'New member';
  end if;
  if tg_op = 'UPDATE' and new.id = auth.uid() and new.account_type = 'student' then
    new.is_verified := false;
  end if;
  return new;
end $$;
revoke execute on function private.protect_names from public, anon, authenticated;

create trigger protect_names_new before insert on public.profiles
  for each row execute function private.protect_names();
-- After "institution_name", which puts the checked name back (triggers run in name order).
create trigger protect_names before update of display_name on public.profiles
  for each row when (old.display_name is distinct from new.display_name)
  execute function private.protect_names();
