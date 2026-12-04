-- Unified case file: one record follows a request through discovery and delivery.
create table if not exists public.work_cases (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null unique references public.leads(id) on delete restrict,
  contact_id uuid references public.crm_contacts(id) on delete set null,
  project_id uuid unique references public.projects(id) on delete set null,
  client_id uuid references auth.users(id) on delete set null,
  title text not null,
  status text not null default 'request'
    check (status in ('request','discovery','proposal','active','rejected','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists work_cases_status_updated_idx on public.work_cases(status,updated_at desc);
create index if not exists work_cases_client_idx on public.work_cases(client_id) where client_id is not null;

create table if not exists public.work_case_events (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.work_cases(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  event_type text not null,
  summary text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists work_case_events_case_created_idx on public.work_case_events(case_id,created_at desc);

create table if not exists public.discovery_forms (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.work_cases(id) on delete cascade,
  title text not null,
  description text not null default '',
  status text not null default 'draft' check (status in ('draft','published','revoked','completed')),
  current_version integer not null default 1 check (current_version > 0),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists discovery_forms_case_created_idx on public.discovery_forms(case_id,created_at desc);

create table if not exists public.discovery_form_versions (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references public.discovery_forms(id) on delete cascade,
  version integer not null check (version > 0),
  source_text text not null,
  schema jsonb not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique(form_id,version)
);

create table if not exists public.discovery_form_links (
  id uuid primary key default gen_random_uuid(),
  form_version_id uuid not null references public.discovery_form_versions(id) on delete restrict,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  recipient_email text not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  sent_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists discovery_form_links_expiry_idx on public.discovery_form_links(expires_at) where revoked_at is null;

create table if not exists public.discovery_submissions (
  id uuid primary key default gen_random_uuid(),
  form_link_id uuid not null unique references public.discovery_form_links(id) on delete restrict,
  case_id uuid not null references public.work_cases(id) on delete restrict,
  status text not null default 'draft' check (status in ('draft','submitted')),
  respondent_name text,
  respondent_email text,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'draft' and submitted_at is null) or (status = 'submitted' and submitted_at is not null))
);
create index if not exists discovery_submissions_case_idx on public.discovery_submissions(case_id,created_at desc);

create table if not exists public.discovery_answers (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.discovery_submissions(id) on delete cascade,
  question_id text not null,
  answer jsonb not null,
  updated_at timestamptz not null default now(),
  unique(submission_id,question_id)
);

create table if not exists public.work_case_documents (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.work_cases(id) on delete restrict,
  submission_id uuid references public.discovery_submissions(id) on delete set null,
  uploaded_by uuid references auth.users(id) on delete set null,
  storage_path text not null unique,
  file_name text not null,
  content_type text,
  file_size bigint not null check (file_size >= 0),
  visibility text not null default 'internal' check (visibility in ('internal','client')),
  created_at timestamptz not null default now()
);
create index if not exists work_case_documents_case_idx on public.work_case_documents(case_id,created_at desc);

-- Backfill existing enquiries without creating duplicate contacts or opportunities.
insert into public.work_cases(lead_id,contact_id,title,status,created_at,updated_at)
select l.id,l.contact_id,coalesce(nullif(trim(l.service),''),'Solicitud') || ' · ' || l.name,
  case
    when l.status='rejected' then 'rejected'
    when l.status in ('closed','cancelled') then 'closed'
    when l.status in ('proposal') then 'proposal'
    when l.status in ('accepted','won','acceptance_revoked') then 'discovery'
    else 'request'
  end,
  l.created_at,l.updated_at
from public.leads l
on conflict (lead_id) do nothing;

create or replace function public.sync_work_case_from_lead()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  insert into public.work_cases(lead_id,contact_id,title,status,created_at,updated_at)
  values (
    new.id,new.contact_id,coalesce(nullif(trim(new.service),''),'Solicitud') || ' · ' || new.name,
    case
      when new.status='rejected' then 'rejected'
      when new.status in ('closed','cancelled') then 'closed'
      when new.status='proposal' then 'proposal'
      when new.status in ('accepted','won','acceptance_revoked') then 'discovery'
      else 'request'
    end,
    new.created_at,new.updated_at
  )
  on conflict (lead_id) do update set
    contact_id=excluded.contact_id,
    title=excluded.title,
    status=excluded.status,
    updated_at=excluded.updated_at;
  return new;
end;
$function$;

drop trigger if exists leads_sync_work_case on public.leads;
create trigger leads_sync_work_case
after insert or update of status,contact_id,service,name on public.leads
for each row execute function public.sync_work_case_from_lead();

-- Internal staff can manage case records. Clients can only read their own case.
alter table public.work_cases enable row level security;
drop policy if exists work_cases_staff_all on public.work_cases;
create policy work_cases_staff_all on public.work_cases
for all to authenticated using (private.is_staff()) with check (private.is_staff());
drop policy if exists work_cases_client_read on public.work_cases;
create policy work_cases_client_read on public.work_cases
for select to authenticated using (client_id = (select auth.uid()) and private.is_active_account());

alter table public.work_case_events enable row level security;
drop policy if exists work_case_events_staff_all on public.work_case_events;
create policy work_case_events_staff_all on public.work_case_events
for all to authenticated using (private.is_staff()) with check (private.is_staff());

alter table public.discovery_forms enable row level security;
drop policy if exists discovery_forms_admin_all on public.discovery_forms;
drop policy if exists discovery_forms_admin_read on public.discovery_forms;
drop policy if exists discovery_forms_admin_insert on public.discovery_forms;
drop policy if exists discovery_forms_admin_update on public.discovery_forms;
create policy discovery_forms_admin_read on public.discovery_forms
for select to authenticated using (private.is_admin());
create policy discovery_forms_admin_insert on public.discovery_forms
for insert to authenticated with check (private.is_admin());
create policy discovery_forms_admin_update on public.discovery_forms
for update to authenticated using (private.is_admin()) with check (private.is_admin());
revoke delete on public.discovery_forms from authenticated;
grant select,insert,update on public.discovery_forms to authenticated;

alter table public.discovery_form_versions enable row level security;
drop policy if exists discovery_form_versions_admin_all on public.discovery_form_versions;
drop policy if exists discovery_form_versions_admin_read on public.discovery_form_versions;
drop policy if exists discovery_form_versions_admin_insert on public.discovery_form_versions;
create policy discovery_form_versions_admin_read on public.discovery_form_versions
for select to authenticated using (private.is_admin());
create policy discovery_form_versions_admin_insert on public.discovery_form_versions
for insert to authenticated with check (private.is_admin());
revoke update,delete on public.discovery_form_versions from authenticated;
grant select,insert on public.discovery_form_versions to authenticated;

-- Public form links are token-only and must be handled through server endpoints.
alter table public.discovery_form_links enable row level security;
alter table public.discovery_submissions enable row level security;
alter table public.discovery_answers enable row level security;
alter table public.work_case_documents enable row level security;
revoke all on public.discovery_form_links,public.discovery_submissions,public.discovery_answers,public.work_case_documents from public,anon,authenticated;
grant all on public.discovery_form_links,public.discovery_submissions,public.discovery_answers,public.work_case_documents to service_role;

grant select,insert,update,delete on public.work_cases,public.work_case_events,public.discovery_forms,public.discovery_form_versions to authenticated,service_role;

comment on table public.work_cases is 'Unified expediente from initial enquiry through discovery, proposal and project delivery.';
comment on table public.discovery_form_versions is 'Immutable snapshots of parsed discovery forms; edits create a new version.';
comment on table public.discovery_form_links is 'Single-use/expiring token records. Never expose raw tokens or grant direct client table access.';


-- Once a response is submitted, neither the submission nor its answers can be altered.
create or replace function public.prevent_submitted_discovery_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  submission_status text;
  old_submission_status text;
  target_submission_id uuid;
begin
  if tg_table_name = 'discovery_submissions' then
    if old.status = 'submitted' then
      raise exception 'Submitted discovery responses are immutable';
    end if;
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    select s.status into old_submission_status
    from public.discovery_submissions s
    where s.id = old.submission_id;
    if old_submission_status = 'submitted' then
      raise exception 'Answers belonging to a submitted response are immutable';
    end if;
  end if;

  if tg_op = 'DELETE' then
    target_submission_id := old.submission_id;
  else
    target_submission_id := new.submission_id;
  end if;
  select s.status into submission_status
  from public.discovery_submissions s
  where s.id = target_submission_id;
  if submission_status = 'submitted' then
    raise exception 'Answers belonging to a submitted response are immutable';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$function$;

drop trigger if exists discovery_submission_immutable on public.discovery_submissions;
create trigger discovery_submission_immutable
before update or delete on public.discovery_submissions
for each row execute function public.prevent_submitted_discovery_mutation();

drop trigger if exists discovery_answers_immutable on public.discovery_answers;
create trigger discovery_answers_immutable
before insert or update or delete on public.discovery_answers
for each row execute function public.prevent_submitted_discovery_mutation();

revoke all on function public.sync_work_case_from_lead(), public.prevent_submitted_discovery_mutation() from public, anon, authenticated;

comment on table public.discovery_submissions is 'Draft responses can be resumed; submitted responses and their answers are immutable.';

-- Mail delivery telemetry is separate from actual recipient delivery.
alter table public.discovery_form_links
  add column if not exists email_status text not null default 'not_attempted',
  add column if not exists email_attempted_at timestamptz,
  add column if not exists email_event_at timestamptz,
  add column if not exists email_message_id text,
  add column if not exists email_message_uuid text,
  add column if not exists email_detail text;
