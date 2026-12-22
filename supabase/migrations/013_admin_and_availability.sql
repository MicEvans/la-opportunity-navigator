-- 013: admin screen support (roles, partner status) and navigator availability.
-- Run after 001-012 are applied. Safe to re-run.

-- ---------------------------------------------------------------------------
-- Navigator availability: navigators at capacity are skipped by round-robin
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists accepting_requests boolean not null default true;

-- Role and organization changes are allowed only through the owner's admin functions below.
-- (Previously the guard allowed only changes made with no signed-in user, i.e. the dashboard.)
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null
     and coalesce(current_setting('app.admin_edit', true), '') <> 'on'
     and (new.org_id is distinct from old.org_id or new.role is distinct from old.role) then
    raise exception 'Organization and role can only be changed by the platform owner';
  end if;
  return new;
end;
$$;

-- Round-robin now skips navigators who are not accepting requests.
create or replace function public.submit_navigator_request(
  p_first_name text,
  p_contact_type text,
  p_contact text,
  p_age_range text
)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  f text := nullif(trim(p_first_name), '');
  c text := nullif(trim(p_contact), '');
  recent int;
  next_navigator uuid;
begin
  if f is null or char_length(f) > 60 then
    raise exception 'Enter a first name';
  end if;
  if c is null then
    raise exception 'Enter how we can reach you';
  end if;
  if p_contact_type not in ('email', 'phone', 'text') then
    raise exception 'Choose how we should reach you';
  end if;
  if p_age_range not in ('under_18', '18_24') then
    raise exception 'Choose an age range';
  end if;
  if p_contact_type = 'email' and c !~* '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' then
    raise exception 'Enter a valid email address';
  end if;
  if p_contact_type in ('phone', 'text') and length(regexp_replace(c, '\D', '', 'g')) < 10 then
    raise exception 'Enter a valid phone number';
  end if;

  select count(*) into recent from public.navigator_requests r where r.created_at > now() - interval '1 hour';
  if recent >= 60 then
    raise exception 'Too many requests right now. Please try again later, or call 211.';
  end if;

  -- Round-robin among navigators who are accepting requests: least recently given one first.
  select p.id into next_navigator
    from public.profiles p
   where p.role = 'navigator' and p.accepting_requests
   order by (select max(r.assigned_at) from public.navigator_requests r where r.assigned_to = p.id) nulls first,
            p.id
   limit 1;

  insert into public.navigator_requests (first_name, contact_type, contact, age_range, status, assigned_to, assigned_at)
  values (f, p_contact_type, c, p_age_range,
          case when next_navigator is null then 'new' else 'assigned' end,
          next_navigator,
          case when next_navigator is null then null else now() end);
end;
$$;

-- A navigator turns their own availability on or off.
create or replace function public.set_my_availability(p_accepting boolean)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'navigator') then
    raise exception 'Only navigators can change availability';
  end if;
  update public.profiles set accepting_requests = p_accepting where id = auth.uid();
end;
$$;

-- ---------------------------------------------------------------------------
-- Owner-only admin functions
-- ---------------------------------------------------------------------------
create or replace function public.admin_list_orgs()
returns table (id uuid, name text, type text, is_partner boolean, partner_verified_on date)
language sql stable security definer set search_path = ''
as $$
  select o.id, o.name, o.type, o.is_partner, o.partner_verified_on
  from public.organizations o
  where public.is_platform_admin()
  order by o.name;
$$;

create or replace function public.admin_list_profiles()
returns table (
  id uuid, first_name text, last_name text, title text, role text,
  org_id uuid, org_name text, accepting_requests boolean
)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.first_name, p.last_name, p.title, p.role,
         p.org_id, o.name, p.accepting_requests
  from public.profiles p
  left join public.organizations o on o.id = p.org_id
  where public.is_platform_admin()
  order by p.role, p.last_name, p.first_name;
$$;

-- The owner sets a person's role and organization. A partner role needs a verified partner organization.
create or replace function public.admin_set_profile(p_user uuid, p_role text, p_org uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only the platform owner can change roles';
  end if;
  if p_user = auth.uid() and p_role <> 'admin' then
    raise exception 'You cannot remove your own owner role here';
  end if;
  if p_role not in ('org_admin', 'case_manager', 'school_social_worker', 'counselor', 'partner_staff',
                    'navigator', 'customer_success', 'admin') then
    raise exception 'Unknown role';
  end if;
  if p_role = 'partner_staff' and not exists (
    select 1 from public.organizations o where o.id = p_org and o.is_partner) then
    raise exception 'Partner staff need a verified partner organization';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_user) then
    raise exception 'Person not found';
  end if;
  perform set_config('app.admin_edit', 'on', true);
  update public.profiles set role = p_role, org_id = p_org where id = p_user;
  insert into public.audit_log (org_id, user_id, action, table_name, record_id)
  values (p_org, auth.uid(), 'role', 'profiles', p_user);
end;
$$;

-- The owner verifies or removes a partner organization.
create or replace function public.admin_set_partner(p_org uuid, p_is_partner boolean)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only the platform owner can verify partners';
  end if;
  update public.organizations
     set is_partner = p_is_partner,
         partner_verified_on = case when p_is_partner then coalesce(partner_verified_on, current_date) else null end
   where id = p_org;
  if not found then raise exception 'Organization not found'; end if;
  insert into public.audit_log (org_id, user_id, action, table_name, record_id)
  values (p_org, auth.uid(), case when p_is_partner then 'verify' else 'unverify' end, 'organizations', p_org);
end;
$$;

-- Owner sets a navigator's availability.
create or replace function public.admin_set_availability(p_user uuid, p_accepting boolean)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only the platform owner can change availability for others';
  end if;
  update public.profiles set accepting_requests = p_accepting where id = p_user and role = 'navigator';
  if not found then raise exception 'Navigator not found'; end if;
end;
$$;

revoke execute on function public.set_my_availability(boolean) from public, anon;
revoke execute on function public.admin_list_orgs() from public, anon;
revoke execute on function public.admin_list_profiles() from public, anon;
revoke execute on function public.admin_set_profile(uuid, text, uuid) from public, anon;
revoke execute on function public.admin_set_partner(uuid, boolean) from public, anon;
revoke execute on function public.admin_set_availability(uuid, boolean) from public, anon;
grant execute on function public.set_my_availability(boolean) to authenticated;
grant execute on function public.admin_list_orgs() to authenticated;
grant execute on function public.admin_list_profiles() to authenticated;
grant execute on function public.admin_set_profile(uuid, text, uuid) to authenticated;
grant execute on function public.admin_set_partner(uuid, boolean) to authenticated;
grant execute on function public.admin_set_availability(uuid, boolean) to authenticated;
