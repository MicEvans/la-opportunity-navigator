-- 002: organizations, staff profiles, client records, referrals, audit log, reports.
-- Run after supabase/schema.sql (001). Safe to re-run.
-- Test data only until the partner's compliance lead has approved and the organization's
-- data-sharing agreement is signed (see organizations.client_data_enabled).

-- ---------------------------------------------------------------------------
-- Organizations (agencies and school districts)
-- ---------------------------------------------------------------------------
create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  type text not null default 'agency' check (type in ('agency', 'school_district')),
  client_data_enabled boolean not null default false,
  agreement_signed_on date,
  approved_by text check (char_length(approved_by) <= 120),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Staff profiles: extend the table from 001
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists org_id uuid references public.organizations (id) on delete set null;
alter table public.profiles add column if not exists first_name text check (char_length(first_name) <= 60);
alter table public.profiles add column if not exists last_name text check (char_length(last_name) <= 60);
alter table public.profiles add column if not exists phone text check (char_length(phone) <= 30);
alter table public.profiles add column if not exists title text check (char_length(title) <= 80);

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('org_admin', 'case_manager', 'school_social_worker', 'admin'));

-- ---------------------------------------------------------------------------
-- Clients (youth). Only first name, last name, date of birth, and sex.
-- ---------------------------------------------------------------------------
create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  first_name text not null check (char_length(first_name) between 1 and 60),
  last_name text not null check (char_length(last_name) between 1 and 60),
  date_of_birth date not null,
  sex text check (sex in ('female', 'male', 'another', 'prefer_not_to_say')),
  -- The agency or school district has authorized sharing this person's information.
  authorization_confirmed boolean not null default false check (authorization_confirmed = true),
  authorized_at timestamptz not null default now(),
  -- Reserved for a stricter guardian-consent step later.
  guardian_consent_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Referrals: which program a client was referred to, and what happened.
-- ---------------------------------------------------------------------------
create table if not exists public.referrals (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  org_id uuid not null references public.organizations (id) on delete cascade,
  program_id text not null check (char_length(program_id) <= 40),
  program_name text not null check (char_length(program_name) <= 200),
  referred_by uuid references auth.users (id) on delete set null,
  referred_on date not null default current_date,
  status text not null default 'referred'
    check (status in ('referred', 'contacted', 'enrolled', 'completed', 'declined', 'unreachable')),
  outcome text check (char_length(outcome) <= 200),
  note text check (char_length(note) <= 500),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Audit log and deletion log. No names: ids, actions, and times only.
-- ---------------------------------------------------------------------------
create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  org_id uuid,
  user_id uuid,
  action text not null check (char_length(action) <= 20),
  table_name text not null check (char_length(table_name) <= 40),
  record_id uuid,
  at timestamptz not null default now()
);

create table if not exists public.deletion_log (
  id bigint generated always as identity primary key,
  org_id uuid,
  requested_by uuid,
  referral_count int not null default 0,
  deleted_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Helper functions (fixed search_path; they read only the signed-in person's row)
-- ---------------------------------------------------------------------------
create or replace function public.current_org_id()
returns uuid
language sql stable security definer set search_path = ''
as $$
  select p.org_id from public.profiles p where p.id = auth.uid();
$$;

create or replace function public.is_org_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'org_admin');
$$;

create or replace function public.org_client_data_enabled()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select o.client_data_enabled from public.organizations o
       join public.profiles p on p.org_id = o.id
      where p.id = auth.uid()),
    false);
$$;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
alter table public.organizations enable row level security;
alter table public.clients enable row level security;
alter table public.referrals enable row level security;
alter table public.audit_log enable row level security;
alter table public.deletion_log enable row level security;

-- Organizations: members can read their own organization. Only the owner (dashboard) changes it.
drop policy if exists "read own organization" on public.organizations;
create policy "read own organization" on public.organizations
  for select using (id = public.current_org_id());

-- Clients: only members of the same organization. Writing needs the organization's gate on.
drop policy if exists "read org clients" on public.clients;
create policy "read org clients" on public.clients
  for select using (org_id = public.current_org_id());

drop policy if exists "add org clients" on public.clients;
create policy "add org clients" on public.clients
  for insert with check (
    org_id = public.current_org_id()
    and public.org_client_data_enabled()
    and created_by = auth.uid()
  );

drop policy if exists "update org clients" on public.clients;
create policy "update org clients" on public.clients
  for update using (org_id = public.current_org_id() and public.org_client_data_enabled())
  with check (org_id = public.current_org_id() and public.org_client_data_enabled());

drop policy if exists "org admin deletes clients" on public.clients;
create policy "org admin deletes clients" on public.clients
  for delete using (org_id = public.current_org_id() and public.is_org_admin());

-- Referrals: same organization, and the referral must point to a client in that organization.
drop policy if exists "read org referrals" on public.referrals;
create policy "read org referrals" on public.referrals
  for select using (org_id = public.current_org_id());

drop policy if exists "add org referrals" on public.referrals;
create policy "add org referrals" on public.referrals
  for insert with check (
    org_id = public.current_org_id()
    and public.org_client_data_enabled()
    and referred_by = auth.uid()
    and exists (select 1 from public.clients c where c.id = client_id and c.org_id = org_id)
  );

drop policy if exists "update org referrals" on public.referrals;
create policy "update org referrals" on public.referrals
  for update using (org_id = public.current_org_id() and public.org_client_data_enabled())
  with check (org_id = public.current_org_id() and public.org_client_data_enabled());

-- Audit and deletion logs: organization admins can read their own organization's entries.
-- No insert policy: only the database functions below write to these tables.
drop policy if exists "admins read org audit" on public.audit_log;
create policy "admins read org audit" on public.audit_log
  for select using (org_id = public.current_org_id() and public.is_org_admin());

drop policy if exists "admins read org deletions" on public.deletion_log;
create policy "admins read org deletions" on public.deletion_log
  for select using (org_id = public.current_org_id() and public.is_org_admin());

-- Staff can edit their own name, phone, and title, but not their organization or role.
drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null
     and (new.org_id is distinct from old.org_id or new.role is distinct from old.role) then
    raise exception 'Organization and role can only be changed by the platform owner';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_fields on public.profiles;
create trigger protect_profile_fields
  before update on public.profiles
  for each row execute function public.protect_profile_fields();

-- ---------------------------------------------------------------------------
-- Timestamps and audit triggers
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists touch_clients on public.clients;
create trigger touch_clients before update on public.clients
  for each row execute function public.touch_updated_at();

drop trigger if exists touch_referrals on public.referrals;
create trigger touch_referrals before update on public.referrals
  for each row execute function public.touch_updated_at();

create or replace function public.audit_row()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  rid uuid;
  oid uuid;
begin
  if tg_op = 'DELETE' then
    rid := old.id;
    oid := old.org_id;
  else
    rid := new.id;
    oid := new.org_id;
  end if;
  insert into public.audit_log (org_id, user_id, action, table_name, record_id)
  values (oid, auth.uid(), lower(tg_op), tg_table_name, rid);
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists audit_clients on public.clients;
create trigger audit_clients after insert or update or delete on public.clients
  for each row execute function public.audit_row();

drop trigger if exists audit_referrals on public.referrals;
create trigger audit_referrals after insert or update or delete on public.referrals
  for each row execute function public.audit_row();

-- ---------------------------------------------------------------------------
-- Functions the app calls (RPC)
-- ---------------------------------------------------------------------------

-- Record that someone opened a client's record.
create or replace function public.log_client_view(p_client uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.clients c where c.id = p_client and c.org_id = public.current_org_id()) then
    raise exception 'Client not found';
  end if;
  insert into public.audit_log (org_id, user_id, action, table_name, record_id)
  values (public.current_org_id(), auth.uid(), 'view', 'clients', p_client);
end;
$$;

-- Record that someone exported the client list.
create or replace function public.log_export()
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if public.current_org_id() is null then
    raise exception 'No organization';
  end if;
  insert into public.audit_log (org_id, user_id, action, table_name, record_id)
  values (public.current_org_id(), auth.uid(), 'export', 'clients', null);
end;
$$;

-- Deletion on request: organization admin only. Removes the client and their referrals.
create or replace function public.delete_client(p_client uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  n int;
begin
  if not public.is_org_admin() then
    raise exception 'Only an organization admin can delete a client';
  end if;
  if not exists (select 1 from public.clients c where c.id = p_client and c.org_id = public.current_org_id()) then
    raise exception 'Client not found';
  end if;
  select count(*) into n from public.referrals r where r.client_id = p_client;
  insert into public.deletion_log (org_id, requested_by, referral_count)
  values (public.current_org_id(), auth.uid(), n);
  delete from public.clients where id = p_client;
end;
$$;

-- Aggregated referral counts for the signed-in person's organization.
-- Any group with fewer than 5 referrals shows no count, so small groups can't identify someone.
create or replace function public.report_referrals(p_from date, p_to date)
returns table (
  program_id text,
  program_name text,
  status text,
  outcome text,
  referrals bigint
)
language sql stable security definer set search_path = ''
as $$
  select r.program_id, r.program_name, r.status, r.outcome,
         case when count(*) >= 5 then count(*) else null end
  from public.referrals r
  where r.org_id = public.current_org_id()
    and r.referred_on between p_from and p_to
  group by r.program_id, r.program_name, r.status, r.outcome
  order by r.program_name, r.status;
$$;

-- Only signed-in people may call these functions.
revoke execute on function public.log_client_view(uuid) from public, anon;
revoke execute on function public.log_export() from public, anon;
revoke execute on function public.delete_client(uuid) from public, anon;
revoke execute on function public.report_referrals(date, date) from public, anon;
grant execute on function public.log_client_view(uuid) to authenticated;
grant execute on function public.log_export() to authenticated;
grant execute on function public.delete_client(uuid) to authenticated;
grant execute on function public.report_referrals(date, date) to authenticated;
