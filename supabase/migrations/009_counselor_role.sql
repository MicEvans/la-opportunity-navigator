-- 009: counselor role. Same access as case managers and school social workers.
-- Run after 001-008. Safe to re-run.

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('org_admin', 'case_manager', 'school_social_worker', 'counselor', 'partner_staff', 'admin'));

-- Staff who may see client records: not partner organizations, and not partner staff.
create or replace function public.can_see_clients()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p join public.organizations o on o.id = p.org_id
    where p.id = auth.uid()
      and p.role in ('org_admin', 'case_manager', 'school_social_worker', 'counselor')
      and not o.is_partner
  );
$$;

-- A case manager, school social worker, or counselor says they shared an approved event.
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
                 and p.role in ('case_manager', 'school_social_worker', 'counselor')) then
    raise exception 'Only case managers, school social workers, and counselors can record a share';
  end if;
  insert into public.event_shares (event_id, user_id) values (p_event, auth.uid())
  on conflict (event_id, user_id) do nothing;
end;
$$;
