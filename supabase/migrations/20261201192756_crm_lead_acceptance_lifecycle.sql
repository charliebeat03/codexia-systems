-- CRM lead acceptance, reversal and audit trail.
alter table public.leads
  drop constraint if exists leads_status_check;

alter table public.leads
  add constraint leads_status_check
  check (status = any (array[
    'new','reviewing','proposal','accepted','acceptance_revoked',
    'cancelled','won','closed','rejected'
  ]));

alter table public.leads
  add column if not exists contact_created_by_acceptance boolean not null default false,
  add column if not exists acceptance_email_sent_at timestamptz,
  add column if not exists acceptance_email_message_uuid text,
  add column if not exists acceptance_email_message_id text,
  add column if not exists acceptance_email_delivery_status text,
  add column if not exists acceptance_email_event_at timestamptz,
  add column if not exists acceptance_email_delivery_detail text,
  add column if not exists reversal_email_sent_at timestamptz,
  add column if not exists reversal_email_message_uuid text,
  add column if not exists reversal_email_message_id text,
  add column if not exists reversal_email_delivery_status text,
  add column if not exists reversal_email_event_at timestamptz,
  add column if not exists reversal_email_delivery_detail text;

alter table public.leads
  drop constraint if exists leads_acceptance_email_delivery_status_check,
  add constraint leads_acceptance_email_delivery_status_check
    check (acceptance_email_delivery_status is null or acceptance_email_delivery_status = any(array[
      'accepted_by_mailjet','sent_to_recipient_server','delivered','bounced','blocked','spam','deferred','unknown'
    ])),
  drop constraint if exists leads_reversal_email_delivery_status_check,
  add constraint leads_reversal_email_delivery_status_check
    check (reversal_email_delivery_status is null or reversal_email_delivery_status = any(array[
      'accepted_by_mailjet','sent_to_recipient_server','delivered','bounced','blocked','spam','deferred','unknown'
    ]));

create table if not exists public.crm_lead_status_history (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  from_status text,
  to_status text not null,
  action text not null check (action = any(array['approve','reject','revoke_acceptance','cancel','resend_acceptance','resend_reversal','resend_rejection'])),
  reason text,
  actor_id uuid references public.profiles(id) on delete set null,
  contact_id uuid references public.crm_contacts(id) on delete set null,
  email_status text,
  email_message_uuid text,
  email_message_id text,
  created_at timestamptz not null default now()
);

create index if not exists crm_lead_status_history_lead_created_idx
  on public.crm_lead_status_history(lead_id, created_at desc);

alter table public.crm_lead_status_history enable row level security;
revoke all on public.crm_lead_status_history from anon;
grant select on public.crm_lead_status_history to authenticated;
drop policy if exists crm_lead_status_history_staff_read on public.crm_lead_status_history;
create policy crm_lead_status_history_staff_read
  on public.crm_lead_status_history for select to authenticated
  using ((select private.is_staff()));

-- Keep contact records intact; only remove the invalid relationship from rejected leads.
update public.leads
set contact_id = null, contact_created_by_acceptance = false
where status = 'rejected' and contact_id is not null;

create or replace function public.crm_apply_lead_decision(
  p_lead_id uuid, p_action text, p_reason text, p_actor_id uuid
) returns jsonb
language plpgsql security definer
set search_path = public, private, pg_temp
as $$
declare
  v_lead public.leads%rowtype;
  v_contact_id uuid;
  v_created boolean := false;
  v_new_status text;
begin
  select * into v_lead from public.leads where id = p_lead_id for update;
  if not found then raise exception 'LEAD_NOT_FOUND' using errcode = 'P0002'; end if;
  v_contact_id := v_lead.contact_id;

  if p_action = 'approve' then
    if v_lead.status not in ('new','reviewing','proposal') then
      raise exception 'LEAD_STATUS_CONFLICT' using errcode = 'P0001';
    end if;
    if v_contact_id is null then
      insert into public.crm_contacts (
        contact_type, display_name, organization_name, email, source, notes, created_by
      ) values (
        case when nullif(btrim(v_lead.organization),'') is null then 'individual' else 'small_business' end,
        v_lead.name, nullif(btrim(v_lead.organization),''), v_lead.email, 'quote_form',
        concat_ws(E'\\n\\n',
          'Solicitud aceptada: ' || v_lead.service,
          case when v_lead.budget is not null then 'Presupuesto orientativo: ' || v_lead.budget end,
          case when v_lead.timing is not null then 'Plazo: ' || v_lead.timing end,
          v_lead.details,
          case when v_lead.features is not null then 'Necesidades: ' || v_lead.features end
        ), p_actor_id
      ) returning id into v_contact_id;
      v_created := true;
    end if;
    v_new_status := 'accepted';
    update public.leads set status=v_new_status, contact_id=v_contact_id,
      contact_created_by_acceptance=v_created where id=p_lead_id;

  elsif p_action = 'reject' then
    if v_lead.status not in ('new','reviewing','proposal') then
      raise exception 'LEAD_STATUS_CONFLICT' using errcode = 'P0001';
    end if;
    if length(btrim(coalesce(p_reason,''))) < 8 then
      raise exception 'REJECTION_REASON_REQUIRED' using errcode = '22023';
    end if;
    v_new_status := 'rejected';
    update public.leads set status=v_new_status, rejection_reason=btrim(p_reason),
      rejection_email_sent_at=null, contact_id=null, contact_created_by_acceptance=false
    where id=p_lead_id;
    v_contact_id := null;

  elsif p_action = 'revoke_acceptance' then
    if v_lead.status <> 'accepted' then
      raise exception 'LEAD_STATUS_CONFLICT' using errcode = 'P0001';
    end if;
    if length(btrim(coalesce(p_reason,''))) < 8 then
      raise exception 'DECISION_REASON_REQUIRED' using errcode = '22023';
    end if;
    v_new_status := 'acceptance_revoked';
    if v_lead.contact_created_by_acceptance then
      update public.leads set status=v_new_status, contact_id=null,
        contact_created_by_acceptance=false where id=p_lead_id;
      v_contact_id := null;
    else
      update public.leads set status=v_new_status where id=p_lead_id;
    end if;

  elsif p_action = 'cancel' then
    if v_lead.status <> 'accepted' then
      raise exception 'LEAD_STATUS_CONFLICT' using errcode = 'P0001';
    end if;
    if length(btrim(coalesce(p_reason,''))) < 8 then
      raise exception 'DECISION_REASON_REQUIRED' using errcode = '22023';
    end if;
    v_new_status := 'cancelled';
    update public.leads set status=v_new_status, contact_created_by_acceptance=false
    where id=p_lead_id;
  else
    raise exception 'INVALID_LEAD_ACTION' using errcode = '22023';
  end if;

  insert into public.crm_lead_status_history(
    lead_id,from_status,to_status,action,reason,actor_id,contact_id
  ) values (
    p_lead_id,v_lead.status,v_new_status,p_action,
    nullif(btrim(coalesce(p_reason,'')),''),p_actor_id,v_contact_id
  );
  return jsonb_build_object('lead_id',p_lead_id,'status',v_new_status,
    'contact_id',v_contact_id,'contact_created',v_created);
end;
$$;

revoke all on function public.crm_apply_lead_decision(uuid,text,text,uuid) from public, anon, authenticated;
grant execute on function public.crm_apply_lead_decision(uuid,text,text,uuid) to service_role;
