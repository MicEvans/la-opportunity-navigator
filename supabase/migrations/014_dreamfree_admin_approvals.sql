-- 014: Dreamfree Admin role and partner-staff approvals.
-- New sign-ups start as 'pending' with no access. A Dreamfree Admin approves them into a verified
-- partner organization as partner staff. Only the platform owner verifies organizations, sets other
-- roles, and changes navigator availability. Run after 001-013 are applied. Safe to re-run.
-- NOTE: public sign-up must also be switched on in the Supabase dashboard (see the handoff note).

-- ---------------------------------------------------------------------------
-- Roles and sign-up fields
-- ---------------------------------------------------------------------------
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('org_admin', 'case_manager', 'school_social_worker', 'counselor', 'partner_staff',
                  'navigator', 'customer_success', 'dreamfree_admin', 'pending', 'admin'));

-- New accounts start with no access. Existing accounts keep their roles.
alter table public.profiles alter column role set default 'pending';

alter table public.profiles add column if not exists requested_org_name text check (char_length(requested_org_name) <= 120);

-- Create the profile for every new account, including sign-ups. Name and organization come from the
-- sign-up form. Invited accounts start as pending too, so set their role when you invite them.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.profiles (id, role, first_name, last_name, requested_org_name)
  values (
    new.id,
    'pending',
    nullif(left(trim(meta ->> 'first_name'), 60), ''),
    nullif(left(trim(meta ->> 'last_name'), 60), ''),
    nullif(left(trim(meta ->> 'requested_org_name'), 120), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.is_dreamfree_staff()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.profiles p
                 where p.id = auth.uid() and p.role in ('admin', 'dreamfree_admin'));
$$;

-- ---------------------------------------------------------------------------
-- Lists: Dreamfree Admins see verified organizations and only pending or partner-staff people.
-- The platform owner sees everyone.
-- ---------------------------------------------------------------------------
create or replace function public.admin_list_orgs()
returns table (id uuid, name text, type text, is_partner boolean, partner_verified_on date)
language sql stable security definer set search_path = ''
as $$
  select o.id, o.name, o.type, o.is_partner, o.partner_verified_on
  from public.organizations o
  where public.is_dreamfree_staff()
  order by o.name;
$$;

drop function if exists public.admin_list_profiles();
create function public.admin_list_profiles()
returns table (
  id uuid, first_name text, last_name text, title text, role text,
  org_id uuid, org_name text, accepting_requests boolean, requested_org_name text
)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.first_name, p.last_name, p.title, p.role,
         p.org_id, o.name, p.accepting_requests, p.requested_org_name
  from public.profiles p
  left join public.organizations o on o.id = p.org_id
  where public.is_platform_admin()
     or (public.is_dreamfree_staff() and p.role in ('pending', 'partner_staff'))
  order by p.role, p.last_name, p.first_name;
$$;

-- ---------------------------------------------------------------------------
-- Setting a role. The owner can set any role. A Dreamfree Admin can only approve a pending person
-- (or change a partner staff member) to partner staff in a verified partner organization.
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_profile(p_user uuid, p_role text, p_org uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  existing_role text;
begin
  if not public.is_dreamfree_staff() then
    raise exception 'Only Dreamfree staff can change roles';
  end if;
  if p_user = auth.uid() and p_role <> 'admin' then
    raise exception 'You cannot remove your own owner role here';
  end if;
  if p_role not in ('org_admin', 'case_manager', 'school_social_worker', 'counselor', 'partner_staff',
                    'navigator', 'customer_success', 'dreamfree_admin', 'pending', 'admin') then
    raise exception 'Unknown role';
  end if;

  select p.role into existing_role from public.profiles p where p.id = p_user;
  if existing_role is null then raise exception 'Person not found'; end if;

  if not public.is_platform_admin() then
    -- Dreamfree Admin: approve pending people or manage partner staff only.
    if p_role <> 'partner_staff' then
      raise exception 'Only the platform owner can set this role';
    end if;
    if existing_role not in ('pending', 'partner_staff') then
      raise exception 'Only the platform owner can change this person''s role';
    end if;
  end if;

  if p_role = 'partner_staff' and not exists (
    select 1 from public.organizations o where o.id = p_org and o.is_partner) then
    raise exception 'Partner staff need a verified partner organization';
  end if;

  perform set_config('app.admin_edit', 'on', true);
  update public.profiles set role = p_role, org_id = p_org where id = p_user;
  insert into public.audit_log (org_id, user_id, action, table_name, record_id)
  values (p_org, auth.uid(), 'role', 'profiles', p_user);
end;
$$;

-- Partner verification, navigator availability, and the platform owner's own settings remain owner-only
-- (their functions are unchanged in 013).

revoke execute on function public.is_dreamfree_staff() from public, anon;
revoke execute on function public.admin_list_orgs() from public, anon;
revoke execute on function public.admin_list_profiles() from public, anon;
revoke execute on function public.admin_set_profile(uuid, text, uuid) from public, anon;
grant execute on function public.is_dreamfree_staff() to authenticated;
grant execute on function public.admin_list_orgs() to authenticated;
grant execute on function public.admin_list_profiles() to authenticated;
grant execute on function public.admin_set_profile(uuid, text, uuid) to authenticated;
