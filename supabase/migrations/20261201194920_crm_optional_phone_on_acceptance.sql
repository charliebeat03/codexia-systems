drop function if exists public.crm_apply_lead_decision(uuid,text,text,uuid);

create function public.crm_apply_lead_decision(
  p_lead_id uuid,
  p_action text,
  p_reason text,
  p_actor_id uuid,
  p_phone text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_lead public.leads%rowtype;
  v_contact_id uuid;
  v_created boolean := false;
  v_new_status text;
  v_history_id uuid;
  v_phone text := nullif(btrim(coalesce(p_phone,'')),'');
begin
  select * into v_lead from public.leads where id=p_lead_id for update;
  if not found then raise exception 'LEAD_NOT_FOUND' using errcode='P0002'; end if;
  v_contact_id:=v_lead.contact_id;

  if p_action='approve' then
    if v_lead.status not in ('new','reviewing','proposal') then raise exception 'LEAD_STATUS_CONFLICT' using errcode='P0001'; end if;
    if v_contact_id is null then
      insert into public.crm_contacts(contact_type,display_name,organization_name,email,phone,source,notes,created_by)
      values (
        case when nullif(btrim(v_lead.organization),'') is null then 'individual' else 'small_business' end,
        v_lead.name,nullif(btrim(v_lead.organization),''),v_lead.email,v_phone,'quote_form',
        concat_ws(E'\\n\\n','Solicitud aceptada: '||v_lead.service,
          case when v_lead.budget is not null then 'Presupuesto orientativo: '||v_lead.budget end,
          case when v_lead.timing is not null then 'Plazo: '||v_lead.timing end,
          v_lead.details,
          case when v_lead.features is not null then 'Necesidades: '||v_lead.features end),p_actor_id
      ) returning id into v_contact_id;
      v_created:=true;
    elsif v_phone is not null then
      update public.crm_contacts set phone=v_phone where id=v_contact_id;
    end if;
    v_new_status:='accepted';
    update public.leads set status=v_new_status,contact_id=v_contact_id,
      contact_created_by_acceptance=v_created where id=p_lead_id;
  elsif p_action='reject' then
    if v_lead.status not in ('new','reviewing','proposal') then raise exception 'LEAD_STATUS_CONFLICT' using errcode='P0001'; end if;
    if length(btrim(coalesce(p_reason,'')))<8 then raise exception 'REJECTION_REASON_REQUIRED' using errcode='22023'; end if;
    v_new_status:='rejected';
    update public.leads set status=v_new_status,rejection_reason=btrim(p_reason),rejection_email_sent_at=null,
      contact_id=null,contact_created_by_acceptance=false where id=p_lead_id;
    v_contact_id:=null;
  elsif p_action='revoke_acceptance' then
    if v_lead.status<>'accepted' then raise exception 'LEAD_STATUS_CONFLICT' using errcode='P0001'; end if;
    if length(btrim(coalesce(p_reason,'')))<8 then raise exception 'DECISION_REASON_REQUIRED' using errcode='22023'; end if;
    v_new_status:='acceptance_revoked';
    if v_lead.contact_created_by_acceptance and v_contact_id is not null then
      update public.leads set status=v_new_status,contact_id=null,contact_created_by_acceptance=false where id=p_lead_id;
      if not exists(select 1 from public.leads where contact_id=v_contact_id)
        and not exists(select 1 from public.crm_opportunities where contact_id=v_contact_id)
        and not exists(select 1 from public.crm_quotes where contact_id=v_contact_id)
        and not exists(select 1 from public.crm_tasks where contact_id=v_contact_id)
        and not exists(select 1 from public.crm_activities where contact_id=v_contact_id) then
        delete from public.crm_contacts where id=v_contact_id;
      end if;
      v_contact_id:=null;
    else update public.leads set status=v_new_status where id=p_lead_id;
    end if;
  elsif p_action='cancel' then
    if v_lead.status<>'accepted' then raise exception 'LEAD_STATUS_CONFLICT' using errcode='P0001'; end if;
    if length(btrim(coalesce(p_reason,'')))<8 then raise exception 'DECISION_REASON_REQUIRED' using errcode='22023'; end if;
    v_new_status:='cancelled';
    update public.leads set status=v_new_status,contact_created_by_acceptance=false where id=p_lead_id;
  else raise exception 'INVALID_LEAD_ACTION' using errcode='22023';
  end if;

  insert into public.crm_lead_status_history(lead_id,from_status,to_status,action,reason,actor_id,contact_id)
  values(p_lead_id,v_lead.status,v_new_status,p_action,nullif(btrim(coalesce(p_reason,'')),''),p_actor_id,v_contact_id)
  returning id into v_history_id;
  return jsonb_build_object('lead_id',p_lead_id,'status',v_new_status,'contact_id',v_contact_id,
    'contact_created',v_created,'history_id',v_history_id);
end;
$$;
revoke all on function public.crm_apply_lead_decision(uuid,text,text,uuid,text) from public,anon,authenticated;
grant execute on function public.crm_apply_lead_decision(uuid,text,text,uuid,text) to service_role;
