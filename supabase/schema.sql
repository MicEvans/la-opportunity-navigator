-- Dreamfree Navigator: case manager accounts and saved resources.
-- Run once: Supabase dashboard > SQL Editor > New query > paste this file > Run.
-- Safe to re-run.

-- One profile per account. Holds no names or client information.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  organization text,
  role text not null default 'case_manager' check (role in ('case_manager', 'admin')),
  created_at timestamptz not null default now()
);

-- Programs a case manager saved. One row per account per program.
-- Program id is the listing id from the sheet (for example SLA-001).
create table if not exists public.saved_programs (
  user_id uuid not null references auth.users (id) on delete cascade,
  program_id text not null check (char_length(program_id) <= 40),
  note text check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  primary key (user_id, program_id)
);

-- Row-level security: every person sees and changes only their own rows.
alter table public.profiles enable row level security;
alter table public.saved_programs enable row level security;

drop policy if exists "read own profile" on public.profiles;
create policy "read own profile" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "read own saved" on public.saved_programs;
create policy "read own saved" on public.saved_programs
  for select using (auth.uid() = user_id);

drop policy if exists "insert own saved" on public.saved_programs;
create policy "insert own saved" on public.saved_programs
  for insert with check (auth.uid() = user_id);

drop policy if exists "update own saved" on public.saved_programs;
create policy "update own saved" on public.saved_programs
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "delete own saved" on public.saved_programs;
create policy "delete own saved" on public.saved_programs
  for delete using (auth.uid() = user_id);

-- Create the profile automatically when an invited account is created.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
