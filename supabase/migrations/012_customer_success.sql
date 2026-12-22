-- 012: customer success. Partner onboarding checklist, and read-only organization progress
-- for the customer success team and the platform owner. No client records are read here.
-- Run after 001-011 are applied. Safe to re-run.

-- ---------------------------------------------------------------------------
-- Onboarding steps (the same list for every organization)
-- ---------------------------------------------------------------------------
create table if not exists public.onboarding_steps (
  step_key text primary key check (char_length(step_key) <= 40),
  label text not null check (char_length(label) <= 200),
  sort_order int not null
);

insert into public.onboarding_steps (step_key, label, sort_order) values
  ('verified', 'Partner organization verified by Dreamfree', 1),
  ('agreement', 'Data-sharing agreement signed (if client records are needed)', 2),
  ('compliance_lead', 'Partner compliance lead named', 3),
  ('staff_signed_in', 'Staff invited and signed in at least once', 4),
  ('profiles_complete', 'Staff profiles completed (name and title)', 5),
  ('training', 'Getting-started training completed', 6),
  ('client_records_enabled', 'Client records turned on after approval', 7),
  ('first_referral', 'First referral sent (test or real)', 8)
on conflict (step_key) do update set label = excluded.label, sort_order = excluded.sort_order;

-- ---------------------------------------------------------------------------
-- Progress: a row means the step is done for that organization
-- ---------------------------------------------------------------------------
create table if not exists public.onboarding_progress (
  org_id uuid not null references public.organizations (id) on delete cascade,
  step_key text not null references public.onboarding_steps (step_key) on delete cascade,
  done_at timestamptz not null default now(),
  done_by uuid references auth.users (id) on delete set null,
  primary key (org_id, step_key)
);

alter table public.onboarding_steps enable row level security;
alter table public.onboarding_progress enable row level security;

drop policy if exists "signed-in read steps" on public.onboarding_steps;
create policy "signed-in read steps" on public.onboarding_steps
  for select using (auth.uid() is not null);

create or replace function public.is_customer_success_or_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role in ('customer_success', 'admin')
  );
$$;

-- Readers: customer success, the platform owner, and members of that organization.
drop policy if exists "read onboarding progress" on public.onboarding_progress;
create policy "read onboarding progress" on public.onboarding_progress
  for select using (
    org_id = public.current_org_id()
    or public.is_customer_success_or_admin()
  );

-- ---------------------------------------------------------------------------
-- Functions
-- ---------------------------------------------------------------------------

-- Customer success and the platform owner: organization list with progress. Names and counts only.
create or replace function public.customer_success_orgs()
returns table (
  id uuid,
  name text,
  type text,
  is_partner boolean,
  client_data_enabled boolean,
  agreement_signed_on date,
  staff_count bigint,
  steps_done bigint,
  steps_total bigint
)
language sql stable security definer set search_path = ''
as $$
  select o.id, o.name, o.type, o.is_partner, o.client_data_enabled, o.agreement_signed_on,
         (select count(*) from public.profiles p where p.org_id = o.id),
         (select count(*) from public.onboarding_progress op where op.org_id = o.id),
         (select count(*) from public.onboarding_steps)
  from public.organizations o
  where public.is_customer_success_or_admin()
  order by o.name;
$$;

-- Checklist for one organization. Visible to customer success, the owner, and that organization's members.
create or replace function public.onboarding_for_org(p_org uuid)
returns table (step_key text, label text, sort_order int, done_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select s.step_key, s.label, s.sort_order, op.done_at
  from public.onboarding_steps s
  left join public.onboarding_progress op on op.step_key = s.step_key and op.org_id = p_org
  where p_org = public.current_org_id() or public.is_customer_success_or_admin()
  order by s.sort_order;
$$;

-- Customer success or the owner ticks or unticks a step.
create or replace function public.set_onboarding_step(p_org uuid, p_step text, p_done boolean)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_customer_success_or_admin() then
    raise exception 'Only customer success or the platform owner can change onboarding';
  end if;
  if not exists (select 1 from public.onboarding_steps s where s.step_key = p_step) then
    raise exception 'Unknown onboarding step';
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

-- Customer success and the owner can see client-record status only through the organization list.
-- Client rows stay protected by the client policies, which exclude these roles.

revoke execute on function public.is_customer_success_or_admin() from public, anon;
revoke execute on function public.customer_success_orgs() from public, anon;
revoke execute on function public.onboarding_for_org(uuid) from public, anon;
revoke execute on function public.set_onboarding_step(uuid, text, boolean) from public, anon;
grant execute on function public.is_customer_success_or_admin() to authenticated;
grant execute on function public.customer_success_orgs() to authenticated;
grant execute on function public.onboarding_for_org(uuid) to authenticated;
grant execute on function public.set_onboarding_step(uuid, text, boolean) to authenticated;

grant select on public.onboarding_steps to authenticated;
grant select on public.onboarding_progress to authenticated;
