-- Use only if your own signed-in account shows "Account awaiting access".
-- Replace the placeholder with the same email you use to sign in to this ERP.
-- This does NOT create a password, delete data, or create any sample account.
do $$
declare
  target_user_id uuid;
  admin_role_id uuid;
begin
  select id into target_user_id
  from auth.users
  where lower(email) = lower('sharmajitendra60481@gmail.com');

  if target_user_id is null then
    raise exception 'No Supabase Auth user found for that email. Create/sign in with that email first.';
  end if;

  select id into admin_role_id from public.roles where code = 'admin';
  if admin_role_id is null then
    raise exception 'Admin role is missing. Run database/bootstrap.sql first.';
  end if;

  insert into public.profiles (id, full_name, email)
  select id, coalesce(raw_user_meta_data->>'full_name', split_part(email, '@', 1)), email
  from auth.users where id = target_user_id
  on conflict (id) do nothing;

  insert into public.admins (id, employee_no)
  values (target_user_id, 'ADMIN-001')
  on conflict (id) do nothing;

  insert into public.user_roles (user_id, role_id)
  values (target_user_id, admin_role_id)
  on conflict do nothing;
end;
$$;
