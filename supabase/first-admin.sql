-- Makes the first admin. Run once, by hand, in the Supabase SQL editor:
--   1. Sign up in the app and confirm the email.
--   2. Replace the address below and run this.
-- It does nothing if an admin already exists.
with promoted as (
  update public.profiles set account_type = 'admin'
  where id = (select id from auth.users where email = 'REPLACE_WITH_YOUR_EMAIL')
    and not exists (select 1 from public.profiles where account_type = 'admin')
  returning id
)
insert into public.admin_audit_log (action, target_type, target_id)
select 'admin.first', 'profile', id from promoted returning target_id;
