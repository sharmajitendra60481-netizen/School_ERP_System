-- Run this after schema.sql. It allows exactly one authenticated user to become
-- the initial administrator. It creates no sample people or school data.
insert into public.roles (code, label) values
  ('student', 'Student'), ('parent', 'Parent'), ('teacher', 'Faculty'), ('admin', 'Administrator')
on conflict (code) do update set label = excluded.label;

create or replace function public.bootstrap_first_admin(p_full_name text, p_phone text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_admin_role uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if exists (
    select 1 from user_roles ur join roles r on r.id = ur.role_id where r.code = 'admin'
  ) then raise exception 'The initial administrator has already been created'; end if;
  if exists (select 1 from profiles where id <> auth.uid()) then
    raise exception 'Initial setup is blocked because another user profile already exists';
  end if;
  select id into v_admin_role from roles where code = 'admin';
  insert into profiles (id, full_name, email, phone)
  select auth.uid(), coalesce(nullif(trim(p_full_name), ''), 'Administrator'), email, p_phone
  from auth.users where id = auth.uid()
  on conflict (id) do update set full_name = excluded.full_name, phone = excluded.phone;
  insert into admins (id, employee_no) values (auth.uid(), 'ADMIN-001') on conflict (id) do nothing;
  insert into user_roles (user_id, role_id) values (auth.uid(), v_admin_role) on conflict do nothing;
end;
$$;
grant execute on function public.bootstrap_first_admin(text, text) to authenticated;

create or replace function public.get_my_role()
returns public.app_role language sql stable security definer set search_path = public as $$
  select r.code
  from public.user_roles ur
  join public.roles r on r.id = ur.role_id
  where ur.user_id = auth.uid()
  order by case r.code when 'admin' then 1 when 'teacher' then 2 when 'parent' then 3 else 4 end
  limit 1;
$$;
grant execute on function public.get_my_role() to authenticated;

alter table public.school_settings enable row level security;
drop policy if exists "authenticated users read school settings" on public.school_settings;
create policy "authenticated users read school settings" on public.school_settings for select to authenticated using (true);

create or replace function public.save_school_settings(p_name text, p_timezone text default 'Asia/Kolkata')
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from user_roles ur join roles r on r.id = ur.role_id
    where ur.user_id = auth.uid() and r.code = 'admin'
  ) then raise exception 'Administrator access required'; end if;
  insert into school_settings (id, school_name, timezone) values (true, p_name, p_timezone)
  on conflict (id) do update set school_name = excluded.school_name, timezone = excluded.timezone;
end;
$$;
grant execute on function public.save_school_settings(text, text) to authenticated;
