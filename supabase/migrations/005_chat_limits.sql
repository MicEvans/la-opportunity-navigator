-- 005: limits and usage for the AI chat. Run after 001-004. Safe to re-run.
-- Only the chat function (service role) reads and writes these tables. No public access.
-- Stores counts and token totals per day, never message text, and visitor buckets are hashed.

create table if not exists public.chat_rate (
  bucket text primary key check (char_length(bucket) <= 120),
  window_start timestamptz not null default now(),
  calls int not null default 0
);

create table if not exists public.chat_usage (
  day date primary key,
  calls int not null default 0,
  input_tokens bigint not null default 0,
  output_tokens bigint not null default 0
);

alter table public.chat_rate enable row level security;
alter table public.chat_usage enable row level security;

-- Counts one call against a bucket within a rolling window. Returns false when the limit is reached.
create or replace function public.chat_check_limit(p_bucket text, p_limit int, p_window_minutes int)
returns boolean
language plpgsql
security definer set search_path = ''
as $$
declare
  current_count int;
begin
  insert into public.chat_rate (bucket, window_start, calls)
  values (p_bucket, now(), 0)
  on conflict (bucket) do nothing;

  update public.chat_rate
     set window_start = now(), calls = 0
   where bucket = p_bucket
     and window_start < now() - make_interval(mins => p_window_minutes);

  update public.chat_rate
     set calls = calls + 1
   where bucket = p_bucket and calls < p_limit
  returning calls into current_count;

  return current_count is not null;
end;
$$;

-- Adds one reply's token counts to today's totals.
create or replace function public.chat_record_usage(p_input int, p_output int)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.chat_usage (day, calls, input_tokens, output_tokens)
  values (current_date, 1, p_input, p_output)
  on conflict (day) do update
    set calls = public.chat_usage.calls + 1,
        input_tokens = public.chat_usage.input_tokens + excluded.input_tokens,
        output_tokens = public.chat_usage.output_tokens + excluded.output_tokens;
end;
$$;

revoke execute on function public.chat_check_limit(text, int, int) from public, anon, authenticated;
revoke execute on function public.chat_record_usage(int, int) from public, anon, authenticated;
grant execute on function public.chat_check_limit(text, int, int) to service_role;
grant execute on function public.chat_record_usage(int, int) to service_role;
