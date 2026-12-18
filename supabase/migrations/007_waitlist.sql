-- 007: waitlist for text messaging (coming soon). Run after 001-005. Safe to re-run.
-- Anyone can join. Nobody can read the list from the website: only the owner reads it in the dashboard.

create table if not exists public.waitlist (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) between 1 and 80),
  contact text not null check (char_length(contact) between 5 and 120),
  contact_type text not null check (contact_type in ('email', 'phone')),
  source text not null default 'front-page' check (char_length(source) <= 40),
  created_at timestamptz not null default now()
);

alter table public.waitlist enable row level security;

drop policy if exists "anyone can join the waitlist" on public.waitlist;
create policy "anyone can join the waitlist" on public.waitlist
  for insert to anon, authenticated
  with check (true);

-- No select policy: the website cannot read the list. Table editor in the dashboard can.
grant insert on public.waitlist to anon, authenticated;
