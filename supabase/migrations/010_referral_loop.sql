-- 010: close the referral loop. A referral sent to a partner organization gets a receipt that
-- the partner can update (received, contacted, connected, unreachable) with a short note.
-- Partner staff never read the referrals table, so they never see client identity.
-- Run after 001-009 are applied. Safe to re-run.

-- ---------------------------------------------------------------------------
-- Referral goes to a partner organization (optional)
-- ---------------------------------------------------------------------------
alter table public.referrals add column if not exists to_org_id uuid references public.organizations (id) on delete set null;

-- Can the signed-in person's referral target be a verified partner? Runs with owner rights so
-- the check works even though a sender cannot read other organizations' rows.
create or replace function public.is_partner_org_id(p_org uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.organizations o where o.id = p_org and o.is_partner);
$$;

-- Fix: the client-belongs-to-this-organization check compared a column with itself.
drop policy if exists "add org referrals" on public.referrals;
create policy "add org referrals" on public.referrals
  for insert with check (
    org_id = public.current_org_id() and public.can_see_clients() and public.org_client_data_enabled()
    and referred_by = auth.uid()
    and exists (select 1 from public.clients c
                where c.id = public.referrals.client_id and c.org_id = public.referrals.org_id)
    and (public.referrals.to_org_id is null or public.is_partner_org_id(public.referrals.to_org_id))
  );

-- The partner cannot be changed after the referral is made (keeps the receipt correct).
create or replace function public.guard_referral_partner()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.to_org_id is distinct from old.to_org_id then
    raise exception 'The partner for a referral cannot be changed. Add a new referral instead.';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_referral_partner on public.referrals;
create trigger guard_referral_partner before update on public.referrals
  for each row execute function public.guard_referral_partner();

-- ---------------------------------------------------------------------------
-- Receipts: program, date, and organization names only. No client fields.
-- ---------------------------------------------------------------------------
create table if not exists public.referral_receipts (
  referral_id uuid primary key references public.referrals (id) on delete cascade,
  from_org_id uuid not null references public.organizations (id) on delete cascade,
  to_org_id uuid not null references public.organizations (id) on delete cascade,
  from_org_name text not null,
  to_org_name text not null,
  program_name text not null check (char_length(program_name) <= 200),
  referred_on date not null,
  status text not null default 'sent'
    check (status in ('sent', 'received', 'contacted', 'connected', 'unreachable')),
  partner_note text check (char_length(partner_note) <= 500),
  confirmed_by uuid references auth.users (id) on delete set null,
  confirmed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists referral_receipts_to_org on public.referral_receipts (to_org_id, referred_on);

-- Create the receipt when a referral is sent to a partner.
create or replace function public.create_referral_receipt()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if new.to_org_id is not null then
    insert into public.referral_receipts
      (referral_id, from_org_id, to_org_id, from_org_name, to_org_name, program_name, referred_on)
    values (
      new.id, new.org_id, new.to_org_id,
      (select o.name from public.organizations o where o.id = new.org_id),
      (select o.name from public.organizations o where o.id = new.to_org_id),
      new.program_name, new.referred_on
    );
  end if;
  return new;
end;
$$;

drop trigger if exists create_referral_receipt on public.referrals;
create trigger create_referral_receipt after insert on public.referrals
  for each row execute function public.create_referral_receipt();

alter table public.referral_receipts enable row level security;

-- Sender sees the partner's response (their own organization's referrals only).
drop policy if exists "sender reads receipts" on public.referral_receipts;
create policy "sender reads receipts" on public.referral_receipts
  for select using (from_org_id = public.current_org_id() and public.can_see_clients());

-- Partner staff see referrals sent to their organization. No client data is in this table.
drop policy if exists "partner reads incoming receipts" on public.referral_receipts;
create policy "partner reads incoming receipts" on public.referral_receipts
  for select using (
    to_org_id = public.current_org_id() and public.is_partner_org()
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('partner_staff', 'org_admin'))
  );

-- No insert, update, or delete policies: the trigger and confirm_referral() below do the writes.

-- ---------------------------------------------------------------------------
-- Functions the app calls
-- ---------------------------------------------------------------------------

-- Partner staff set how a referral was handled. Changes only status and note.
create or replace function public.confirm_referral(p_referral uuid, p_status text, p_note text default null)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  target_org uuid;
begin
  if p_status not in ('received', 'contacted', 'connected', 'unreachable') then
    raise exception 'Status must be received, contacted, connected, or unreachable';
  end if;
  select r.to_org_id into target_org
    from public.referral_receipts r
   where r.referral_id = p_referral
     and r.to_org_id = public.current_org_id()
     and public.is_partner_org()
     and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('partner_staff', 'org_admin'));
  if target_org is null then
    raise exception 'Referral not found';
  end if;
  update public.referral_receipts
     set status = p_status, partner_note = nullif(trim(p_note), ''),
         confirmed_by = auth.uid(), confirmed_at = now()
   where referral_id = p_referral;
  insert into public.audit_log (org_id, user_id, action, table_name, record_id)
  values (target_org, auth.uid(), 'confirm', 'referral_receipts', p_referral);
end;
$$;

-- Partner organizations a sender can choose from. Names only.
create or replace function public.list_partner_orgs()
returns table (id uuid, name text)
language sql stable security definer set search_path = ''
as $$
  select o.id, o.name from public.organizations o
  where o.is_partner and public.can_see_clients()
  order by o.name;
$$;

revoke execute on function public.is_partner_org_id(uuid) from public, anon;
revoke execute on function public.confirm_referral(uuid, text, text) from public, anon;
revoke execute on function public.list_partner_orgs() from public, anon;
grant execute on function public.is_partner_org_id(uuid) to authenticated;
grant execute on function public.confirm_referral(uuid, text, text) to authenticated;
grant execute on function public.list_partner_orgs() to authenticated;

grant select on public.referral_receipts to authenticated;
