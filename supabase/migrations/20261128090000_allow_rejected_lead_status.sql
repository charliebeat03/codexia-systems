alter table public.leads drop constraint if exists leads_status_check;

alter table public.leads add constraint leads_status_check
  check (status = any (array['new'::text, 'reviewing'::text, 'proposal'::text, 'won'::text, 'closed'::text, 'rejected'::text]));
