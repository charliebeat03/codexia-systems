create or replace function public.crm_record_quote_payment(
  p_quote_id uuid,
  p_amount numeric,
  p_payment_method text,
  p_reference text,
  p_notes text,
  p_actor_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_quote public.crm_quotes%rowtype;
  v_paid numeric(14,2);
  v_next numeric(14,2);
  v_status text;
  v_payment_id uuid;
begin
  if p_amount is null or p_amount <= 0 or p_amount > 9999999999 then
    raise exception 'PAYMENT_AMOUNT_INVALID' using errcode='22023';
  end if;
  select * into v_quote from public.crm_quotes where id=p_quote_id for update;
  if not found then raise exception 'QUOTE_NOT_FOUND' using errcode='P0002'; end if;
  if v_quote.status <> 'accepted' then raise exception 'QUOTE_NOT_ACCEPTED' using errcode='P0001'; end if;
  select coalesce(sum(amount),0) into v_paid from public.crm_quote_payments where quote_id=p_quote_id;
  v_next := round(v_paid + p_amount,2);
  if v_next > v_quote.total then raise exception 'PAYMENT_EXCEEDS_BALANCE' using errcode='22023'; end if;

  insert into public.crm_quote_payments(
    quote_id,amount,currency,payment_method,reference,notes,confirmed_by,confirmed_at
  ) values (
    p_quote_id,round(p_amount,2),v_quote.currency,
    nullif(left(btrim(coalesce(p_payment_method,'')),80),''),
    nullif(left(btrim(coalesce(p_reference,'')),160),''),
    nullif(left(btrim(coalesce(p_notes,'')),1000),''),
    p_actor_id,now()
  ) returning id into v_payment_id;

  v_status := case when v_next >= v_quote.total then 'paid' when v_next > 0 then 'partial' else 'unpaid' end;
  update public.crm_quotes set payment_status=v_status where id=p_quote_id;
  insert into public.activity_log(actor_id,entity_type,entity_id,action,summary)
  values(p_actor_id,'quote',p_quote_id,'payment_manually_confirmed',
    'Pago externo confirmado manualmente para presupuesto #'||v_quote.quote_number||
    ': '||round(p_amount,2)||' '||v_quote.currency||'. Total confirmado: '||v_next||'.');
  return jsonb_build_object('ok',true,'payment_id',v_payment_id,'payment_status',v_status,
    'total_paid',v_next,'balance',round(v_quote.total-v_next,2));
end;
$$;
revoke all on function public.crm_record_quote_payment(uuid,numeric,text,text,text,uuid) from public, anon, authenticated;
grant execute on function public.crm_record_quote_payment(uuid,numeric,text,text,text,uuid) to service_role;
