-- 004: event flyers (private storage) and the approval rule that covers them.
-- Run after 001, 002, and 003. Safe to re-run.

-- Flyer path (object name in the event-flyers bucket), e.g. <org_id>/<event_id>.png
alter table public.events add column if not exists flyer_path text
  check (flyer_path is null or char_length(flyer_path) <= 200);

-- Private bucket: images only, 5 MB each.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('event-flyers', 'event-flyers', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- Approval guard, now including the flyer: changing an approved event's flyer sends it back to review.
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
          new.cost, new.registration_url, new.contact_phone, new.flyer_path)
        is distinct from row(old.title, old.description, old.need_category, old.starts_at, old.ends_at,
          old.is_virtual, old.venue, old.address, old.zip, old.service_area, old.age_min, old.age_max,
          old.cost, old.registration_url, old.contact_phone, old.flyer_path);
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

-- Who can see a flyer:
--  * anyone, while the event is approved and not over (the public events page);
--  * the posting organization's staff, for their own flyers;
--  * the platform owner, for review.
drop policy if exists "public reads approved flyers" on storage.objects;
create policy "public reads approved flyers" on storage.objects
  for select to anon, authenticated
  using (
    bucket_id = 'event-flyers'
    and exists (select 1 from public.events e
                where e.flyer_path = storage.objects.name
                  and e.status = 'approved' and e.ends_at >= now())
  );

drop policy if exists "partner reads own flyers" on storage.objects;
create policy "partner reads own flyers" on storage.objects
  for select to authenticated
  using (bucket_id = 'event-flyers' and (storage.foldername(name))[1] = public.current_org_id()::text);

drop policy if exists "owner reads all flyers" on storage.objects;
create policy "owner reads all flyers" on storage.objects
  for select to authenticated
  using (bucket_id = 'event-flyers' and public.is_platform_admin());

-- Partner staff upload to their own organization's folder only, and can remove their own files.
drop policy if exists "partner uploads flyers" on storage.objects;
create policy "partner uploads flyers" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'event-flyers'
    and (storage.foldername(name))[1] = public.current_org_id()::text
    and public.is_partner_org()
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('partner_staff', 'org_admin'))
  );

drop policy if exists "partner removes own flyers" on storage.objects;
create policy "partner removes own flyers" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'event-flyers'
    and (storage.foldername(name))[1] = public.current_org_id()::text
    and public.is_partner_org()
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('partner_staff', 'org_admin'))
  );
