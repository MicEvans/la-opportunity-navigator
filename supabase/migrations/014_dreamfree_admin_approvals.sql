-- 014: customer success runs staff setup. Organizations are created in the app, staff are invited
-- in the app, and onboarding ticks itself from the data. The platform owner still verifies partners,
-- sets owner-only roles, and changes navigator availability (unchanged, see 013).
-- Run after 001-013 are applied. Safe to re-run.

-- ---------------------------------------------------------------------------
-- Profiles: email for staff lists; new accounts start as 'pending' (no access)
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists email text check (char_length(email) <= 254);

-- Backfill emails for existing accounts (one time, owner-run migration).
update public.profiles p set email = u.email
  from auth.users u
 where u.id = p.id and p.email is null;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, role, email)
  values (new.id, 'pending', left(new.email, 254))
  on conflict (id) do nothing;
  return new;
end;
$$;

-- Back to the 013 role list: no Dreamfree admin role. Customer success is the delegated admin.
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('org_admin', 'case_manager', 'school_social_worker', 'counselor', 'partner_staff',
                  'navigator', 'customer_success', 'pending', 'admin'));

-- ---------------------------------------------------------------------------
-- Organization kinds: partner, cbo, school. Derived from existing columns; no new column needed.
-- ---------------------------------------------------------------------------
create or replace function public.org_kind(p_org uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select case
           when o.is_partner then 'partner'
           when o.type = 'school_district' then 'school'
           else 'cbo'
         end
  from public.organizations o where o.id = p_org;
$$;

-- Which roles an organization may hold. Partner staff require a verified partner.
create or replace function public.validate_staff_role(p_org uuid, p_role text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select case public.org_kind(p_org)
    when 'partner' then p_role in ('partner_staff', 'org_admin')
    when 'cbo' then p_role in ('case_manager', 'org_admin')
    when 'school' then p_role in ('school_social_worker', 'counselor', 'org_admin')
    else false
  end;
$$;

create or replace function public.is_customer_success_or_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.profiles p
                 where p.id = auth.uid() and p.role in ('customer_success', 'admin'));
$$;

-- ---------------------------------------------------------------------------
-- Customer success: create an organization. Partners start unverified; the owner verifies them.
-- ---------------------------------------------------------------------------
create or replace function public.create_organization(p_name text, p_kind text)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  new_id uuid;
begin
  if not public.is_customer_success_or_admin() then
    raise exception 'Only customer success or the platform owner can add organizations';
  end if;
  if p_kind not in ('partner', 'cbo', 'school') then
    raise exception 'Kind must be partner, cbo, or school';
  end if;
  insert into public.organizations (name, type, client_data_enabled, is_partner)
  values (
    trim(p_name),
    case when p_kind = 'school' then 'school_district' else 'agency' end,
    false,
    false
  )
  returning id into new_id;
  insert into public.audit_log (org_id, user_id, action, table_name, record_id)
  values (new_id, auth.uid(), 'create', 'organizations', new_id);
  return new_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Staff list for one organization (names, roles, emails only)
-- ---------------------------------------------------------------------------
create or replace function public.list_org_staff(p_org uuid)
returns table (id uuid, first_name text, last_name text, title text, role text, email text)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.first_name, p.last_name, p.title, p.role, p.email
  from public.profiles p
  where p.org_id = p_org and public.is_customer_success_or_admin()
  order by p.role, p.last_name, p.first_name;
$$;

-- Customer success sets a staff member's role within their organization's kind.
-- Owner-only roles (navigator, customer success, owner) are not set here.
create or replace function public.set_staff_member(p_user uuid, p_org uuid, p_role text)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  existing_org uuid;
begin
  if not public.is_customer_success_or_admin() then
    raise exception 'Only customer success or the platform owner can set staff roles';
  end if;
  if not public.validate_staff_role(p_org, p_role) then
    raise exception 'That role does not fit this kind of organization';
  end if;
  select p.org_id into existing_org from public.profiles p where p.id = p_user;
  if not found then raise exception 'Person not found'; end if;
  perform set_config('app.admin_edit', 'on', true);
  update public.profiles set role = p_role, org_id = p_org where id = p_user;
  insert into public.audit_log (org_id, user_id, action, table_name, record_id)
  values (p_org, auth.uid(), 'role', 'profiles', p_user);
end;
$$;

-- ---------------------------------------------------------------------------
-- Onboarding: steps apply to some kinds only; most ticks come from the data.
-- ---------------------------------------------------------------------------
alter table public.onboarding_steps add column if not exists applies_to text[] not null
  default array['partner', 'cbo', 'school'];
update public.onboarding_steps set applies_to = array['partner'] where step_key = 'verified';
update public.onboarding_steps set applies_to = array['partner', 'cbo', 'school']
  where step_key in ('agreement', 'compliance_lead', 'staff_signed_in', 'profiles_complete',
                     'training', 'client_records_enabled', 'first_referral');
insert into public.onboarding_steps (step_key, label, sort_order, applies_to) values
  ('verified', 'Partner organization verified by Dreamfree', 1, array['partner'])
on conflict (step_key) do update set label = excluded.label, sort_order = excluded.sort_order, applies_to = excluded.applies_to;

-- Steps the data can answer. The rest (compliance lead named, training done) are ticked by hand.
create or replace function public.org_step_auto(p_org uuid, p_step text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select case p_step
    when 'verified' then coalesce((select o.is_partner from public.organizations o where o.id = p_org), false)
    when 'agreement' then exists (select 1 from public.organizations o where o.id = p_org and o.agreement_signed_on is not null)
    when 'staff_signed_in' then exists (
      select 1 from public.profiles p join auth.users u on u.id = p.id
      where p.org_id = p_org and u.last_sign_in_at is not null)
    when 'profiles_complete' then exists (select 1 from public.profiles p where p.org_id = p_org)
      and not exists (select 1 from public.profiles p where p.org_id = p_org
                      and (p.first_name is null or p.last_name is null or p.title is null))
    when 'client_records_enabled' then coalesce((select o.client_data_enabled from public.organizations o where o.id = p_org), false)
    when 'first_referral' then exists (select 1 from public.referrals r where r.org_id = p_org)
    else false
  end;
$$;

-- Checklist for one organization. Done = ticked by hand or answered by the data.
drop function if exists public.onboarding_for_org(uuid);
create function public.onboarding_for_org(p_org uuid)
returns table (step_key text, label text, sort_order int, done_at timestamptz, done boolean, automatic boolean)
language sql stable security definer set search_path = ''
as $$
  select s.step_key, s.label, s.sort_order, op.done_at,
         (op.step_key is not null or public.org_step_auto(p_org, s.step_key)) as done,
         public.org_step_auto(p_org, s.step_key) as automatic
  from public.onboarding_steps s
  left join public.onboarding_progress op on op.step_key = s.step_key and op.org_id = p_org
  where (p_org = public.current_org_id() or public.is_customer_success_or_admin())
    and public.org_kind(p_org) = any (s.applies_to)
  order by s.sort_order;
$$;

-- Organization list with progress for the customer success team.
create or replace function public.customer_success_orgs()
returns table (
  id uuid, name text, type text, is_partner boolean, client_data_enabled boolean,
  agreement_signed_on date, staff_count bigint, steps_done bigint, steps_total bigint
)
language sql stable security definer set search_path = ''
as $$
  select o.id, o.name, o.type, o.is_partner, o.client_data_enabled, o.agreement_signed_on,
         (select count(*) from public.profiles p where p.org_id = o.id),
         (select count(*) from public.onboarding_for_org(o.id) s where s.done),
         (select count(*) from public.onboarding_for_org(o.id) s)
  from public.organizations o
  where public.is_customer_success_or_admin()
  order by o.name;
$$;

-- Manual steps only. Automatic steps cannot be ticked by hand.
create or replace function public.set_onboarding_step(p_org uuid, p_step text, p_done boolean)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_customer_success_or_admin() then
    raise exception 'Only customer success or the platform owner can change onboarding';
  end if;
  if p_step not in ('compliance_lead', 'training') then
    raise exception 'That step is done automatically from the data';
  end if;
  if not exists (select 1 from public.organizations o where o.id = p_org) then
    raise exception 'Organization not found';
  end if;
  if p_done then
    insert into public.onboarding_progress (org_id, step_key, done_by)
    values (p_org, p_step, auth.uid())
    on conflict (org_id, step_key) do nothing;
  else
    delete from public.onboarding_progress where org_id = p_org and step_key = p_step;
  end if;
  insert into public.audit_log (org_id, user_id, action, table_name, record_id)
  values (p_org, auth.uid(), case when p_done then 'onboard' else 'unonboard' end, 'onboarding_progress', null);
end;
$$;

-- ---------------------------------------------------------------------------
-- Owner-only functions back to the 013 definitions (no Dreamfree admin scope)
-- ---------------------------------------------------------------------------
drop function if exists public.admin_list_profiles();
create function public.admin_list_profiles()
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

create or replace function public.admin_list_orgs()
returns table (id uuid, name text, type text, is_partner boolean, partner_verified_on date)
language sql stable security definer set search_path = ''
as $$
  select o.id, o.name, o.type, o.is_partner, o.partner_verified_on
  from public.organizations o
  where public.is_platform_admin()
  order by o.name;
$$;

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------
revoke execute on function public.org_kind(uuid) from public, anon;
revoke execute on function public.validate_staff_role(uuid, text) from public, anon;
revoke execute on function public.create_organization(text, text) from public, anon;
revoke execute on function public.list_org_staff(uuid) from public, anon;
revoke execute on function public.set_staff_member(uuid, uuid, text) from public, anon;
revoke execute on function public.org_step_auto(uuid, text) from public, anon;
revoke execute on function public.admin_list_profiles() from public, anon;
revoke execute on function public.admin_list_orgs() from public, anon;
grant execute on function public.org_kind(uuid) to authenticated;
grant execute on function public.validate_staff_role(uuid, text) to authenticated;
grant execute on function public.create_organization(text, text) to authenticated;
grant execute on function public.list_org_staff(uuid) to authenticated;
grant execute on function public.set_staff_member(uuid, uuid, text) to authenticated;
grant execute on function public.org_step_auto(uuid, text) to authenticated;
grant execute on function public.admin_list_profiles() to authenticated;
grant execute on function public.admin_list_orgs() to authenticated;
