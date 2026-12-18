-- 008: separate first and last name columns for the waitlist. Run after 007. Safe to re-run.
-- The combined name column stays, so nothing already saved is lost.

alter table public.waitlist add column if not exists first_name text
  check (first_name is null or char_length(first_name) between 1 and 40);
alter table public.waitlist add column if not exists last_name text
  check (last_name is null or char_length(last_name) between 1 and 40);

-- Fill the new columns for entries saved before this change.
update public.waitlist
   set first_name = split_part(name, ' ', 1),
       last_name = nullif(trim(substr(name, length(split_part(name, ' ', 1)) + 1)), '')
 where first_name is null;
