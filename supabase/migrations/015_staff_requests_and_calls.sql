-- 015: staff can ask a navigator about a referral; navigators record call outcomes.
-- Youth and staff requests share one queue and one round-robin. Run after 001-014. Safe to re-run.
-- No client names, dates of birth, or free-text notes are added here.

-- ---------------------------------------------------------------------------
-- Columns on the existing request table
-- ---------------------------------------------------------------------------
alter table public.navigator_requests add column if not exists source text not null default 'youth'
  check (source in ('youth', 'staff'));
alter table public.navigator_requests add column if not exists org_id uuid references public.organizations (id) on delete set null;
alter table public.navigator_requests add column if not exists org_name text check (char_length(org_name) <= 120);
alter table public.navigator_requests add column if not exists requested_by uuid references auth.users (id) on delete set null;
alter table public.navigator_requests add column if not exists need text check (char_length(need) <= 40);
alter table public.navigator_requests add column if not exists attempts int not null default 0 check (attempts >= 0);
alter table public.navigator_requests add column if not exists last_outcome text
  check (last_outcome in ('reached', 'voicemail', 'no_answer'));
alter table public.navigator_requests add column if not exists last_called_at timestamptz;

-- Staff requests have no age range. Youth requests keep the two age choices.
alter table public.navigator_requests drop constraint if exists navigator_requests_age_range_check;
alter table public.navigator_requests add constraint navigator_requests_age_range_check
  check (age_range in ('under_18', '18_24', 'unknown'));

-- ---------------------------------------------------------------------------
-- One round-robin for youth and staff requests: least recently given a request first
-- ---------------------------------------------------------------------------
create or replace function public.next_available_navigator()
returns uuid
language sql stable security definer set search_path = ''
as $$
  select p.id from public.profiles p
   where p.role = 'navigator' and p.accepting_requests
   order by (select max(r.assigned_at) from public.navigator_requests r where r.assigned_to = p.id) nulls first,
            p.id
   limit 1;
$$;

-- Youth request (public form). Same rules as 013, now using the shared helper.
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
  next_navigator uuid := public.next_available_navigator();
begin
  if f is null or char_length(f) > 60 then raise exception 'Enter a first name'; end if;
  if c is null then raise exception 'Enter how we can reach you'; end if;
  if p_contact_type not in ('email', 'phone', 'text') then raise exception 'Choose how we should reach you'; end if;
  if p_age_range not in ('under_18', '18_24') then raise exception 'Choose an age range'; end if;
  if p_contact_type = 'email' and c !~* '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' then raise exception 'Enter a valid email address'; end if;
  if p_contact_type in ('phone', 'text') and length(regexp_replace(c, '\D', '', 'g')) < 10 then
    raise exception 'Enter a valid phone number';
  end if;
  select count(*) into recent from public.navigator_requests r
   where r.source = 'youth' and r.created_at > now() - interval '1 hour';
  if recent >= 60 then raise exception 'Too many requests right now. Please try again later, or call 211.'; end if;

  insert into public.navigator_requests (first_name, contact_type, contact, age_range, status, assigned_to, assigned_at, source)
  values (f, p_contact_type, c, p_age_range,
          case when next_navigator is null then 'new' else 'assigned' end,
          next_navigator,
          case when next_navigator is null then null else now() end,
          'youth');
end;
$$;

-- ---------------------------------------------------------------------------
-- Staff request: a case manager, counselor, school social worker, or organization admin asks a navigator
-- about a referral. Only a first name, a need, and a callback number.
-- ---------------------------------------------------------------------------
create or replace function public.submit_staff_request(p_first_name text, p_need text, p_callback text)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  f text := nullif(trim(p_first_name), '');
  c text := nullif(trim(p_callback), '');
  caller_org uuid;
  caller_org_name text;
  recent int;
  next_navigator uuid := public.next_available_navigator();
begin
  if not exists (select 1 from public.profiles p
                 where p.id = auth.uid()
                   and p.role in ('case_manager', 'school_social_worker', 'counselor', 'org_admin')) then
    raise exception 'Only case managers, school social workers, counselors, and organization admins can ask a navigator';
  end if;
  if f is null or char_length(f) > 60 then raise exception 'Enter the young person''s first name'; end if;
  if p_need not in ('Food', 'Housing', 'Mental health', 'Transportation', 'Workforce', 'Other') then
    raise exception 'Choose a need';
  end if;
  if c is null or length(regexp_replace(c, '\D', '', 'g')) < 10 then
    raise exception 'Enter your callback phone number';
  end if;
  select p.org_id into caller_org from public.profiles p where p.id = auth.uid();
  select o.name into caller_org_name from public.organizations o where o.id = caller_org;
  select count(*) into recent from public.navigator_requests r
   where r.requested_by = auth.uid() and r.created_at > now() - interval '1 hour';
  if recent >= 30 then raise exception 'Too many requests right now. Please try again later.'; end if;

  insert into public.navigator_requests (first_name, contact_type, contact, age_range, status, assigned_to, assigned_at,
                                         source, org_id, org_name, requested_by, need)
  values (f, 'phone', c, 'unknown',
          case when next_navigator is null then 'new' else 'assigned' end,
          next_navigator,
          case when next_navigator is null then null else now() end,
          'staff', caller_org, caller_org_name, auth.uid(), p_need);
end;
$$;

-- ---------------------------------------------------------------------------
-- Navigator records the outcome of a call. Outcome buttons only: no notes.
-- ---------------------------------------------------------------------------
create or replace function public.log_navigator_call(p_request uuid, p_outcome text)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if p_outcome not in ('reached', 'voicemail', 'no_answer', 'closed') then
    raise exception 'Outcome must be reached, voicemail, no answer, or closed';
  end if;
  update public.navigator_requests r
     set attempts = r.attempts + case when p_outcome = 'closed' then 0 else 1 end,
         last_outcome = case when p_outcome = 'closed' then r.last_outcome else p_outcome end,
         last_called_at = case when p_outcome = 'closed' then r.last_called_at else now() end,
         status = case p_outcome
                    when 'reached' then 'contacted'
                    when 'closed' then 'closed'
                    else 'assigned'
                  end,
         updated_at = now()
   where r.id = p_request
     and (r.assigned_to = auth.uid() or public.is_platform_admin());
  if not found then raise exception 'Request not found'; end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Who can read what
-- ---------------------------------------------------------------------------
-- Staff read the requests they submitted (first name, need, and status; no other staff's requests).
drop policy if exists "requester reads own requests" on public.navigator_requests;
create policy "requester reads own requests" on public.navigator_requests
  for select using (requested_by = auth.uid());

revoke execute on function public.next_available_navigator() from public, anon;
revoke execute on function public.submit_staff_request(text, text, text) from public, anon;
revoke execute on function public.log_navigator_call(uuid, text) from public, anon;
grant execute on function public.next_available_navigator() to authenticated;
grant execute on function public.submit_staff_request(text, text, text) to authenticated;
grant execute on function public.log_navigator_call(uuid, text) to authenticated;
