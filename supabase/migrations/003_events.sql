-- 003: events and outreach board.
-- Run after 001 and 002. Safe to re-run.
-- Partner organizations post events; the platform owner approves every event before it is public.

-- ---------------------------------------------------------------------------
-- Partners and roles
-- ---------------------------------------------------------------------------
alter table public.organizations add column if not exists is_partner boolean not null default false;
alter table public.organizations add column if not exists partner_verified_on date;

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('org_admin', 'case_manager', 'school_social_worker', 'partner_staff', 'admin'));

-- Helpers
create or replace function public.is_partner_org()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select o.is_partner from public.organizations o join public.profiles p on p.org_id = o.id
      where p.id = auth.uid()), false);
$$;

create or replace function public.is_platform_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin');
$$;

-- Staff who may see client records: not partner organizations, and not partner staff.
create or replace function public.can_see_clients()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p join public.organizations o on o.id = p.org_id
    where p.id = auth.uid()
      and p.role in ('org_admin', 'case_manager', 'school_social_worker')
      and not o.is_partner
  );
$$;

-- ---------------------------------------------------------------------------
-- Client and referral policies: rewritten so partner staff can never read clients
-- ---------------------------------------------------------------------------
drop policy if exists "read org clients" on public.clients;
create policy "read org clients" on public.clients
  for select using (org_id = public.current_org_id() and public.can_see_clients());

drop policy if exists "add org clients" on public.clients;
create policy "add org clients" on public.clients
  for insert with check (
    org_id = public.current_org_id() and public.can_see_clients()
    and public.org_client_data_enabled() and created_by = auth.uid()
  );

drop policy if exists "update org clients" on public.clients;
create policy "update org clients" on public.clients
  for update using (org_id = public.current_org_id() and public.can_see_clients() and public.org_client_data_enabled())
  with check (org_id = public.current_org_id() and public.can_see_clients() and public.org_client_data_enabled());

drop policy if exists "org admin deletes clients" on public.clients;
create policy "org admin deletes clients" on public.clients
  for delete using (org_id = public.current_org_id() and public.is_org_admin() and public.can_see_clients());

drop policy if exists "read org referrals" on public.referrals;
create policy "read org referrals" on public.referrals
  for select using (org_id = public.current_org_id() and public.can_see_clients());

drop policy if exists "add org referrals" on public.referrals;
create policy "add org referrals" on public.referrals
  for insert with check (
    org_id = public.current_org_id() and public.can_see_clients() and public.org_client_data_enabled()
    and referred_by = auth.uid()
    and exists (select 1 from public.clients c where c.id = client_id and c.org_id = org_id)
  );

drop policy if exists "update org referrals" on public.referrals;
create policy "update org referrals" on public.referrals
  for update using (org_id = public.current_org_id() and public.can_see_clients() and public.org_client_data_enabled())
  with check (org_id = public.current_org_id() and public.can_see_clients() and public.org_client_data_enabled());

-- ---------------------------------------------------------------------------
-- Events
-- ---------------------------------------------------------------------------
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  org_name text,
  created_by uuid references auth.users (id) on delete set null,
  title text not null check (char_length(title) between 3 and 140),
  description text check (char_length(description) <= 2000),
  need_category text not null default 'Other'
    check (need_category in ('Food', 'Housing', 'Mental health', 'Transportation', 'Workforce', 'Other')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  is_virtual boolean not null default false,
  venue text check (char_length(venue) <= 120),
  address text check (char_length(address) <= 200),
  zip text check (zip is null or zip ~ '^[0-9]{5}$'),
  service_area text check (char_length(service_area) <= 80),
  age_min int check (age_min is null or age_min between 0 and 30),
  age_max int check (age_max is null or age_max between 0 and 30),
  cost text not null default 'free' check (cost in ('free', 'low', 'paid')),
  registration_url text check (registration_url is null or registration_url ~* '^https://'),
  contact_phone text check (char_length(contact_phone) <= 30),
  status text not null default 'draft' check (status in ('draft', 'pending', 'approved', 'rejected', 'cancelled')),
  review_note text check (char_length(review_note) <= 500),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at >= starts_at),
  check (age_min is null or age_max is null or age_max >= age_min)
);

create table if not exists public.event_saves (
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create table if not exists public.event_shares (
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  shared_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create table if not exists public.digest_prefs (
  user_id uuid primary key references auth.users (id) on delete cascade,
  enabled boolean not null default false,
  needs text[] not null default '{}',
  zips text[] not null default '{}',
  updated_at timestamptz not null default now()
);

alter table public.events enable row level security;
alter table public.event_saves enable row level security;
alter table public.event_shares enable row level security;
alter table public.digest_prefs enable row level security;

-- Guard: only the platform owner can approve or review; approved events return to review when changed.
create or replace function public.guard_event()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  reviewing boolean := coalesce(current_setting('app.review', true), '') = 'on';
  content_changed boolean;
begin
  if tg_op = 'INSERT' then
    new.org_name := (select o.name from public.organizations o where o.id = new.org_id);
    new.created_by := coalesce(new.created_by, auth.uid());
    if not reviewing and new.status = 'approved' then
      raise exception 'Only the platform owner can approve an event';
    end if;
  else
    new.org_name := old.org_name;
    if not reviewing then
      if new.status = 'approved' and old.status is distinct from 'approved' then
        raise exception 'Only the platform owner can approve an event';
      end if;
      if new.reviewed_by is distinct from old.reviewed_by
         or new.reviewed_at is distinct from old.reviewed_at
         or new.review_note is distinct from old.review_note then
        raise exception 'Review fields are managed by the platform owner';
      end if;
      content_changed := row(new.title, new.description, new.need_category, new.starts_at, new.ends_at,
          new.is_virtual, new.venue, new.address, new.zip, new.service_area, new.age_min, new.age_max,
          new.cost, new.registration_url, new.contact_phone)
        is distinct from row(old.title, old.description, old.need_category, old.starts_at, old.ends_at,
          old.is_virtual, old.venue, old.address, old.zip, old.service_area, old.age_min, old.age_max,
          old.cost, old.registration_url, old.contact_phone);
      if old.status = 'approved' and new.status = 'approved' and content_changed then
        new.status := 'pending';
        new.reviewed_by := null;
        new.reviewed_at := null;
        new.review_note := null;
      end if;
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists guard_event on public.events;
create trigger guard_event before insert or update on public.events
  for each row execute function public.guard_event();

-- Events policies
drop policy if exists "public reads approved events" on public.events;
create policy "public reads approved events" on public.events
  for select using (status = 'approved' and ends_at >= now());

drop policy if exists "members read own organization events" on public.events;
create policy "members read own organization events" on public.events
  for select using (org_id = public.current_org_id());

drop policy if exists "platform owner reads all events" on public.events;
create policy "platform owner reads all events" on public.events
  for select using (public.is_platform_admin());

drop policy if exists "partner staff create events" on public.events;
create policy "partner staff create events" on public.events
  for insert with check (
    org_id = public.current_org_id() and public.is_partner_org()
    and created_by = auth.uid() and status in ('draft', 'pending')
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('partner_staff', 'org_admin'))
  );

drop policy if exists "partner staff update own events" on public.events;
create policy "partner staff update own events" on public.events
  for update using (
    org_id = public.current_org_id() and public.is_partner_org()
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('partner_staff', 'org_admin'))
  ) with check (
    org_id = public.current_org_id() and public.is_partner_org()
    and status in ('draft', 'pending', 'rejected', 'cancelled')
  );

drop policy if exists "org admin deletes unpublished events" on public.events;
create policy "org admin deletes unpublished events" on public.events
  for delete using (
    org_id = public.current_org_id() and public.is_org_admin()
    and status in ('draft', 'pending', 'rejected', 'cancelled')
  );

-- Saves and shares: each person sees only their own rows (counts come from event_reach).
drop policy if exists "own saves" on public.event_saves;
create policy "own saves" on public.event_saves
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own shares" on public.event_shares;
create policy "own shares" on public.event_shares
  for select using (user_id = auth.uid());

drop policy if exists "own digest prefs" on public.digest_prefs;
create policy "own digest prefs" on public.digest_prefs
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Functions
-- ---------------------------------------------------------------------------

-- Platform owner approves or rejects a pending event.
create or replace function public.review_event(p_event uuid, p_status text, p_note text default null)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only the platform owner can review events';
  end if;
  if p_status not in ('approved', 'rejected') then
    raise exception 'Status must be approved or rejected';
  end if;
  perform set_config('app.review', 'on', true);
  update public.events
     set status = p_status, review_note = p_note, reviewed_by = auth.uid(), reviewed_at = now()
   where id = p_event;
  if not found then raise exception 'Event not found'; end if;
end;
$$;

-- Engagement counts for a partner's own event. Counts under 5 are hidden.
create or replace function public.event_reach(p_event uuid)
returns table (saves bigint, shares bigint)
language sql stable security definer set search_path = ''
as $$
  select
    case when (select count(*) from public.event_saves s where s.event_id = p_event) >= 5
         then (select count(*) from public.event_saves s where s.event_id = p_event) else null end,
    case when (select count(*) from public.event_shares h where h.event_id = p_event) >= 5
         then (select count(*) from public.event_shares h where h.event_id = p_event) else null end
  where exists (select 1 from public.events e where e.id = p_event and e.org_id = public.current_org_id());
$$;

-- A case manager or school social worker says they shared an approved event.
create or replace function public.record_event_share(p_event uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.events e where e.id = p_event and e.status = 'approved') then
    raise exception 'Event is not available';
  end if;
  if not exists (select 1 from public.profiles p where p.id = auth.uid()
                 and p.role in ('case_manager', 'school_social_worker')) then
    raise exception 'Only case managers and school social workers can record a share';
  end if;
  insert into public.event_shares (event_id, user_id) values (p_event, auth.uid())
  on conflict (event_id, user_id) do nothing;
end;
$$;

revoke execute on function public.review_event(uuid, text, text) from public, anon;
revoke execute on function public.event_reach(uuid) from public, anon;
revoke execute on function public.record_event_share(uuid) from public, anon;
grant execute on function public.review_event(uuid, text, text) to authenticated;
grant execute on function public.event_reach(uuid) to authenticated;
grant execute on function public.record_event_share(uuid) to authenticated;

-- Table permissions (row-level security above still limits what each person sees).
grant select on public.events to anon;
grant select, insert, update, delete on public.events to authenticated;
grant select, insert, delete on public.event_saves to authenticated;
grant select, insert on public.event_shares to authenticated;
grant select, insert, update, delete on public.digest_prefs to authenticated;
