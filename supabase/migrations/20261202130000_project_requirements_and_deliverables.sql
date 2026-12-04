-- Project scope and delivery tracking stay attached to the same work case.

-- Legacy CRM opportunities already carry lead_id. When they produce a project,
-- attach that project to the lead's existing work case instead of creating a second record.
create or replace function public.sync_work_case_from_opportunity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  linked_case_id uuid;
  should_link boolean := false;
begin
  if tg_op = 'INSERT' then
    should_link := new.project_id is not null;
  else
    should_link := new.project_id is not null and old.project_id is distinct from new.project_id;
  end if;
  if should_link and new.lead_id is not null then
    update public.work_cases w
    set project_id = new.project_id,
        client_id = (select p.client_id from public.projects p where p.id = new.project_id),
        status = 'active',
        updated_at = now()
    where w.lead_id = new.lead_id
      and (w.project_id is null or w.project_id = new.project_id)
      and not exists (
        select 1 from public.work_cases existing
        where existing.project_id = new.project_id and existing.id <> w.id
      )
    returning w.id into linked_case_id;
    if linked_case_id is not null then
      insert into public.work_case_events(case_id,actor_id,event_type,summary,metadata)
      values(linked_case_id,new.created_by,'project_linked','El expediente quedó vinculado a un proyecto.',jsonb_build_object('project_id',new.project_id,'opportunity_id',new.id));
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists crm_opportunity_sync_work_case on public.crm_opportunities;
create trigger crm_opportunity_sync_work_case
after insert or update on public.crm_opportunities
for each row execute function public.sync_work_case_from_opportunity();

-- Backfill legacy opportunities that already created projects before unified cases existed.
with candidates as (
  select distinct on (o.lead_id) o.lead_id,o.project_id,p.client_id,o.id as opportunity_id
  from public.crm_opportunities o
  join public.projects p on p.id = o.project_id
  where o.lead_id is not null and o.project_id is not null
  order by o.lead_id,o.created_at desc,o.id desc
), linked as (
  update public.work_cases w
  set project_id = c.project_id,
      client_id = c.client_id,
      status = 'active',
      updated_at = now()
  from candidates c
  where w.lead_id = c.lead_id
    and w.project_id is null
    and not exists (
      select 1 from public.work_cases existing
      where existing.project_id = c.project_id
    )
  returning w.id,w.project_id
)
insert into public.work_case_events(case_id,event_type,summary,metadata)
select id,'project_linked','Expediente existente vinculado a su proyecto.',jsonb_build_object('project_id',project_id)
from linked;

create table if not exists public.project_requirements (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.work_cases(id) on delete restrict,
  project_id uuid references public.projects(id) on delete set null,
  requirement_type text not null check (requirement_type in ('functional','non_functional','business_rule','constraint')),
  title text not null,
  description text not null default '',
  acceptance_criteria text not null default '',
  priority text not null default 'normal' check (priority in ('low','normal','high','critical')),
  status text not null default 'not_started' check (status in ('not_started','in_progress','completed','blocked')),
  weight numeric(7,2) not null default 1 check (weight > 0 and weight <= 1000),
  visibility text not null default 'internal' check (visibility in ('internal','client')),
  assigned_to uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists project_requirements_case_idx on public.project_requirements(case_id,status);
create index if not exists project_requirements_project_idx on public.project_requirements(project_id) where project_id is not null;

create table if not exists public.project_deliverables (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.work_cases(id) on delete restrict,
  project_id uuid references public.projects(id) on delete set null,
  title text not null,
  description text not null default '',
  status text not null default 'planned' check (status in ('planned','in_progress','review','accepted','blocked')),
  weight numeric(7,2) not null default 1 check (weight > 0 and weight <= 1000),
  visibility text not null default 'client' check (visibility in ('internal','client')),
  due_at date,
  github_issue_url text,
  github_pull_request_url text,
  github_milestone_url text,
  github_release_url text,
  assigned_to uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists project_deliverables_case_idx on public.project_deliverables(case_id,status);
create index if not exists project_deliverables_project_idx on public.project_deliverables(project_id) where project_id is not null;

create or replace function public.link_work_case_to_project()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.project_id is not null then
    update public.project_requirements
      set project_id = new.project_id
      where case_id = new.id and project_id is null;
    update public.project_deliverables
      set project_id = new.project_id
      where case_id = new.id and project_id is null;
    update public.work_cases
      set client_id = (select p.client_id from public.projects p where p.id = new.project_id),
          status = 'active',
          updated_at = now()
      where id = new.id;
  end if;
  return new;
end;
$function$;

drop trigger if exists work_case_project_link on public.work_cases;
create trigger work_case_project_link
after insert or update of project_id on public.work_cases
for each row when (new.project_id is not null)
execute function public.link_work_case_to_project();

create or replace function public.sync_work_case_client_from_project()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  update public.work_cases
  set client_id = new.client_id, updated_at = now()
  where project_id = new.id and client_id is distinct from new.client_id;
  return new;
end;
$function$;

drop trigger if exists projects_sync_work_case_client on public.projects;
create trigger projects_sync_work_case_client
after update of client_id on public.projects
for each row execute function public.sync_work_case_client_from_project();

revoke all on function public.sync_work_case_from_opportunity(), public.link_work_case_to_project(), public.sync_work_case_client_from_project() from public, anon, authenticated;

create or replace view public.project_delivery_progress
with (security_invoker = true)
as
select
  p.id as project_id,
  case when coalesce(sum(items.weight),0)=0 then 0
    else round(100 * sum(items.weight * items.completion) / sum(items.weight))::integer
  end as calculated_progress,
  count(items.id)::integer as tracked_items
from public.projects p
left join (
  select project_id, id, weight,
    case status
      when 'completed' then 1.0
      when 'accepted' then 1.0
      when 'review' then 0.85
      when 'in_progress' then 0.5
      else 0.0
    end as completion
  from public.project_requirements
  where project_id is not null
  union all
  select project_id, id, weight,
    case status
      when 'completed' then 1.0
      when 'accepted' then 1.0
      when 'review' then 0.85
      when 'in_progress' then 0.5
      else 0.0
    end as completion
  from public.project_deliverables
  where project_id is not null
) items on items.project_id = p.id
where private.is_staff() or exists (
  select 1 from public.projects visible
  where visible.id = p.id
    and visible.client_id = (select auth.uid())
    and private.is_active_account()
)
group by p.id;

alter table public.project_requirements enable row level security;
drop policy if exists project_requirements_staff_all on public.project_requirements;
create policy project_requirements_staff_all on public.project_requirements
for all to authenticated using (private.is_staff()) with check (private.is_staff());
drop policy if exists project_requirements_client_read on public.project_requirements;
create policy project_requirements_client_read on public.project_requirements
for select to authenticated using (
  visibility='client' and exists (
    select 1 from public.work_cases c
    where c.id=case_id and c.client_id=(select auth.uid()) and private.is_active_account()
  )
);

alter table public.project_deliverables enable row level security;
drop policy if exists project_deliverables_staff_all on public.project_deliverables;
create policy project_deliverables_staff_all on public.project_deliverables
for all to authenticated using (private.is_staff()) with check (private.is_staff());
drop policy if exists project_deliverables_client_read on public.project_deliverables;
create policy project_deliverables_client_read on public.project_deliverables
for select to authenticated using (
  visibility='client' and exists (
    select 1 from public.work_cases c
    where c.id=case_id and c.client_id=(select auth.uid()) and private.is_active_account()
  )
);

grant select,insert,update,delete on public.project_requirements,public.project_deliverables to authenticated,service_role;
grant select on public.project_delivery_progress to authenticated,service_role;

comment on view public.project_delivery_progress is 'Weighted delivery progress based only on approved requirements and deliverables, never commit counts or code volume.';
