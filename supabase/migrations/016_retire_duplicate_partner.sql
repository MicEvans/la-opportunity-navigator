-- 016: retire an unused duplicate "Test Partner Nonprofit" organization.
-- Only changes the one unused copy: it stops being a partner and is renamed so it can't be chosen by mistake.
-- Guarded: does nothing if anyone, any event, or any referral is attached to it.
-- Run after 001-015 are applied. Safe to re-run.

do $$
declare
  dup constant uuid := '55904e77-0d00-4ce2-b979-04079686e06c';
  attached int;
begin
  select (select count(*) from public.profiles p where p.org_id = dup)
       + (select count(*) from public.events e where e.org_id = dup)
       + (select count(*) from public.referrals r where r.org_id = dup or r.to_org_id = dup)
       + (select count(*) from public.referral_receipts rr where rr.from_org_id = dup or rr.to_org_id = dup)
    into attached;
  if attached = 0 then
    update public.organizations
       set is_partner = false,
           partner_verified_on = null,
           name = 'Test Partner Nonprofit (duplicate, unused)'
     where id = dup and name = 'Test Partner Nonprofit';
  end if;
end $$;
