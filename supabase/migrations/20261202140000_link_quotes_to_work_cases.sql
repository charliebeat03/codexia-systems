-- Bind a proposal directly to its single work case so the customer journey does not require a manual opportunity step.
alter table public.crm_quotes
  add column if not exists work_case_id uuid references public.work_cases(id) on delete set null;

create index if not exists crm_quotes_work_case_idx
  on public.crm_quotes(work_case_id) where work_case_id is not null;

create or replace function private.sync_work_case_from_accepted_quote()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  target_project_id uuid;
  target_client_id uuid;
  target_case_id uuid;
begin
  if old.status is not distinct from new.status and old.work_case_id is not distinct from new.work_case_id then
    return new;
  end if;

  target_case_id := new.work_case_id;
  if target_case_id is null and new.opportunity_id is not null then
    select w.id into target_case_id
    from public.crm_opportunities o
    join public.work_cases w on w.lead_id = o.lead_id
    where o.id = new.opportunity_id
    limit 1;
  end if;
  if target_case_id is null then
    return new;
  end if;

  if new.status = 'accepted' then
    select p.id,p.client_id into target_project_id,target_client_id
    from public.projects p
    where p.quote_id = new.id;

    if target_project_id is null then
      raise exception 'QUOTE_ACCEPTED_PROJECT_MISSING';
    end if;

    update public.work_cases
    set project_id = target_project_id,
        client_id = coalesce(target_client_id,client_id),
        status = 'active',
        updated_at = now()
    where id = target_case_id
      and (project_id is null or project_id = target_project_id);

    if not found then
      raise exception 'QUOTE_WORK_CASE_LINK_CONFLICT';
    end if;

    insert into public.work_case_events(case_id,event_type,summary,metadata)
    values(target_case_id,'quote_accepted','El cliente aceptó la propuesta y el expediente pasó a proyecto.',jsonb_build_object('quote_id',new.id,'project_id',target_project_id));
  elsif new.status = 'rejected' then
    insert into public.work_case_events(case_id,event_type,summary,metadata)
    values(target_case_id,'quote_rejected','El cliente rechazó la propuesta.',jsonb_build_object('quote_id',new.id));
  end if;
  return new;
end;
$function$;

drop trigger if exists crm_quotes_link_work_case_after_acceptance on public.crm_quotes;
create trigger crm_quotes_link_work_case_after_acceptance
after update of status, work_case_id on public.crm_quotes
for each row execute function private.sync_work_case_from_accepted_quote();

comment on column public.crm_quotes.work_case_id is 'Optional direct link to the unified customer work case; accepting the quote activates the same case as a project.';
