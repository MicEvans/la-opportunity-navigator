-- 011: youth requests for a navigator, round-robin assignment, and two new staff roles.
-- Run after 001-010 are applied. Safe to re-run.
-- Youth submit through a public function only. They cannot read the table.
-- Under-18 requests store first name and one contact method only (see the privacy notice).

-- ---------------------------------------------------------------------------
-- Roles: navigator (Dreamfree staff who hold youth caseloads), customer_success (partner onboarding)
-- ---------------------------------------------------------------------------
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('org_admin', 'case_manager', 'school_social_worker', 'counselor', 'partner_staff',
                  'navigator', 'customer_success', 'admin'));

-- Dreamfree's own organization holds youth caseloads that did not come from a partner.
-- Client data stays off (client_data_enabled = false) until the compliance lead approves.
insert into public.organizations (name, type, client_data_enabled, is_partner)
select 'Dreamfree Navigator', 'agency', false, false
where not exists (select 1 from public.organizations where name = 'Dreamfree Navigator');

-- ---------------------------------------------------------------------------
-- Requests
-- ---------------------------------------------------------------------------
create table if not exists public.navigator_requests (
  id uuid primary key default gen_random_uuid(),
  first_name text not null check (char_length(first_name) between 1 and 60),
  contact_type text not null check (contact_type in ('email', 'phone', 'text')),
  contact text not null check (char_length(contact) between 5 and 200),
  age_range text not null check (age_range in ('under_18', '18_24')),
  status text not null default 'new' check (status in ('new', 'assigned', 'contacted', 'closed')),
  assigned_to uuid references auth.users (id) on delete set null,
  assigned_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists navigator_requests_assigned on public.navigator_requests (assigned_to, status);

alter table public.navigator_requests enable row level security;

-- Navigators see only requests assigned to them. The platform owner sees all.
drop policy if exists "navigator reads own requests" on public.navigator_requests;
create policy "navigator reads own requests" on public.navigator_requests
  for select using (
    assigned_to = auth.uid()
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'navigator')
  );

drop policy if exists "admin reads all requests" on public.navigator_requests;
create policy "admin reads all requests" on public.navigator_requests
  for select using (public.is_platform_admin());

-- No insert, update, or delete policies: functions below do the writes.

-- ---------------------------------------------------------------------------
-- Youth submit a request (public, no sign-in)
-- ---------------------------------------------------------------------------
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

  -- Simple abuse limit for the public form.
  select count(*) into recent from public.navigator_requests r where r.created_at > now() - interval '1 hour';
  if recent >= 60 then
    raise exception 'Too many requests right now. Please try again later, or call 211.';
  end if;

  -- Round-robin: the navigator who was given a request least recently gets the next one.
  select p.id into next_navigator
    from public.profiles p
   where p.role = 'navigator'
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

-- ---------------------------------------------------------------------------
-- Staff: the platform owner reassigns; a navigator or the owner updates status
-- ---------------------------------------------------------------------------
create or replace function public.assign_navigator_request(p_request uuid, p_navigator uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only the platform owner can reassign a request';
  end if;
  if p_navigator is not null and not exists (
    select 1 from public.profiles p where p.id = p_navigator and p.role = 'navigator') then
    raise exception 'That person is not a navigator';
  end if;
  update public.navigator_requests
     set assigned_to = p_navigator,
         assigned_at = case when p_navigator is null then null else now() end,
         status = case when p_navigator is null then 'new' else 'assigned' end,
         updated_at = now()
   where id = p_request;
  if not found then raise exception 'Request not found'; end if;
end;
$$;

create or replace function public.update_navigator_request(p_request uuid, p_status text)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if p_status not in ('assigned', 'contacted', 'closed') then
    raise exception 'Status must be assigned, contacted, or closed';
  end if;
  update public.navigator_requests
     set status = p_status, updated_at = now()
   where id = p_request
     and (assigned_to = auth.uid() or public.is_platform_admin());
  if not found then raise exception 'Request not found'; end if;
end;
$$;

-- Owner's reassign menu: navigator names only.
create or replace function public.list_navigators()
returns table (id uuid, first_name text, last_name text)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.first_name, p.last_name from public.profiles p
  where p.role = 'navigator' and public.is_platform_admin()
  order by p.first_name, p.last_name;
$$;

revoke execute on function public.list_navigators() from public, anon;
grant execute on function public.list_navigators() to authenticated;

revoke execute on function public.submit_navigator_request(text, text, text, text) from public;
revoke execute on function public.assign_navigator_request(uuid, uuid) from public, anon;
revoke execute on function public.update_navigator_request(uuid, text) from public, anon;
grant execute on function public.submit_navigator_request(text, text, text, text) to anon, authenticated;
grant execute on function public.assign_navigator_request(uuid, uuid) to authenticated;
grant execute on function public.update_navigator_request(uuid, text) to authenticated;

grant select on public.navigator_requests to authenticated;
