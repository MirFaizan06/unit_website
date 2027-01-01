-- Phase 8: two-step sign-in for admins, deleting an account, and cleaning up old data.

-- What the person's sign-in token says. Missing or broken details count as nothing.
create function private.token() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb;
$$;

-- An admin's password alone opens nothing: 'aal2' means a code from their phone was checked too.
-- "Is not distinct" answers no when the detail is missing. A plain "=" would answer null, and
-- the callers' "if not is_admin()" would then let the person through.
create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.token() ->> 'aal' is not distinct from 'aal2' and exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and account_status = 'active' and account_type = 'admin');
$$;

-- Files that no longer belong to anything. The file service deletes them.
create table public.leftover_files (
  object_key text primary key,
  created_at timestamptz not null default now()
);
alter table public.leftover_files enable row level security;
revoke all on public.leftover_files from anon, authenticated;

create function private.remember_leftover_file() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.materials
    where object_key = old.object_key and id is distinct from
      case when tg_table_name = 'materials' then old.id end) then
    insert into public.leftover_files (object_key) values (old.object_key) on conflict do nothing;
  end if;
  return null;
end $$;
create trigger remember_file after delete on public.upload_intents
  for each row execute function private.remember_leftover_file();
create trigger remember_file after delete on public.materials
  for each row execute function private.remember_leftover_file();

-- Deletes the caller's account and everything personal. Published material stays, without the
-- name. Asks for a sign-in within the last ten minutes, so a phone left unlocked is not enough.
create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_type text;
  v_signed_in numeric;
begin
  select account_type into v_type from public.profiles where id = v_user for update;
  if not found then raise exception 'NOT_ALLOWED'; end if;
  -- An admin is first made an ordinary member by hand, so the last one cannot vanish.
  if v_type = 'admin' then raise exception 'NOT_ALLOWED'; end if;
  select max((entry ->> 'timestamp')::numeric) into v_signed_in
  from jsonb_array_elements(private.token() -> 'amr') entry;
  if v_signed_in is null or v_signed_in < extract(epoch from now() - interval '10 minutes') then
    raise exception 'SIGN_IN_AGAIN';
  end if;
  delete from public.materials
  where uploader_id = v_user and status in ('draft', 'pending_review', 'rejected');
  update public.materials set uploader_display = 'Former member' where uploader_id = v_user;
  delete from auth.users where id = v_user;
  insert into public.admin_audit_log (action, target_type, target_id)
  values ('user.self_delete', 'profile', v_user);
end $$;

-- Deletes data past its keeping time, and returns the stored files to delete with it.
-- An admin starts it. How long each thing is kept is also stated in the privacy notice.
create function public.service_begin_cleanup(p_user uuid) returns text[]
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles
    where id = p_user and account_type = 'admin' and account_status = 'active') then
    raise exception 'NOT_ALLOWED';
  end if;
  -- A day is far longer than an upload link lasts, so nothing still in progress is touched.
  delete from public.upload_intents
  where (consumed_at is null and expires_at < now() - interval '1 day')
    or consumed_at < now() - interval '30 days';
  delete from public.materials
  where (status = 'rejected' and reviewed_at < now() - interval '90 days')
    or (status = 'removed' and reviewed_at < now() - interval '180 days');
  delete from public.notifications where created_at < now() - interval '180 days';
  delete from public.material_download_events where created_at < now() - interval '1 year';
  delete from public.admin_audit_log where created_at < now() - interval '2 years';
  return array(select object_key from public.leftover_files order by created_at limit 1000);
end $$;

create function public.service_finish_cleanup(p_user uuid, p_keys text[]) returns integer
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.leftover_files where object_key = any (p_keys);
  insert into public.admin_audit_log (admin_id, action, target_type, metadata)
  values (p_user, 'files.cleanup', 'files', jsonb_build_object('files', cardinality(p_keys)));
  return cardinality(p_keys);
end $$;

-- Public addresses for search engines: published material, and the places that have some.
create function public.sitemap_paths() returns jsonb
language sql stable set search_path = '' as $$
  with published as (
    select slug, university_id, college_id, published_at from public.materials
    where status = 'published' order by published_at desc limit 5000)
  select coalesce(jsonb_agg(path order by path), '[]') from (
    select '/materials/' || slug as path from published
    union select '/universities/' || u.slug from published p
      join public.universities u on u.id = p.university_id
    union select '/colleges/' || c.slug from published p
      join public.colleges c on c.id = p.college_id) x;
$$;

-- Lookups made when an account or a material is deleted, and by the subject on requests.
create index on public.material_reports (material_id);
create index on public.material_saves (material_id);
create index on public.material_dismissals (material_id);
create index on public.material_shares (recipient_id);
create index on public.notifications (actor_id);
create index on public.material_requests (subject_id);
create index on public.upload_intents (material_id);

revoke execute on all functions in schema private from public;
revoke execute on all functions in schema public from public;
revoke execute on function private.token, private.remember_leftover_file from anon, authenticated;
revoke execute on function public.delete_my_account from anon;
grant execute on function public.delete_my_account to authenticated;
grant execute on function public.sitemap_paths to anon, authenticated;
revoke execute on function public.service_begin_cleanup, public.service_finish_cleanup
  from anon, authenticated;
grant execute on function public.service_begin_cleanup, public.service_finish_cleanup
  to service_role;
