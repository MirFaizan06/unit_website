-- Run once on a NEW, empty project, after "supabase db push --remote" and before loading a
-- backup. The migrations put a few starter rows in some tables, which would clash with the same
-- rows in the backup. It refuses to run where anyone has an account, so it cannot wipe a live site.
do $$
declare
  t text;
begin
  if exists (select 1 from auth.users) then
    raise exception 'This project already has accounts. Nothing was changed.';
  end if;
  for t in select format('%I.%I', schemaname, tablename) from pg_tables where schemaname = 'public'
  loop
    execute 'truncate ' || t || ' cascade';
  end loop;
end $$;
