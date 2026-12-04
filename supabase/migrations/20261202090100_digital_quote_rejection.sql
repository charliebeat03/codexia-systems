create or replace function public.crm_reject_public_quote(
  p_token_hash text,
  p_approver_name text,
  p_approver_email text,
  p_reason text default null
) returns jsonb
language plpgsql
security invoker
set search_path = public, private, pg_temp
as $$
declare
  v_token public.crm_quote_access_tokens%rowtype;
  v_quote public.crm_quotes%rowtype;
  v_version public.crm_quote_versions%rowtype;
  v_contact public.crm_contacts%rowtype;
  v_name text := btrim(coalesce(p_approver_name, ''));
  v_email text := lower(btrim(coalesce(p_approver_email, '')));
  v_reason text := left(btrim(coalesce(p_reason, '')), 1200);
begin
  if p_token_hash !~ '^[a-f0-9]{64}$' or length(v_name) not between 2 and 160
    or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'QUOTE_APPROVER_INVALID' using errcode = '22023';
  end if;
  select * into v_token from public.crm_quote_access_tokens
  where token_hash=p_token_hash and used_at is null and revoked_at is null for update;
  if not found then raise exception 'QUOTE_LINK_USED_OR_INVALID' using errcode = 'P0001'; end if;
  if v_token.expires_at <= now() then raise exception 'QUOTE_LINK_EXPIRED' using errcode = 'P0001'; end if;
  select * into v_quote from public.crm_quotes where id=v_token.quote_id for update;
  if not found then raise exception 'QUOTE_NOT_FOUND' using errcode = 'P0002'; end if;
  if v_quote.status <> 'sent' then raise exception 'QUOTE_NOT_OPEN' using errcode = 'P0001'; end if;
  select * into v_version from public.crm_quote_versions where id=v_token.version_id;
  if not found or v_version.version_number <> v_quote.current_version then
    raise exception 'QUOTE_VERSION_SUPERSEDED' using errcode = 'P0001';
  end if;
  if v_quote.valid_until is not null and v_quote.valid_until < current_date then
    raise exception 'QUOTE_EXPIRED' using errcode = 'P0001';
  end if;
  select * into v_contact from public.crm_contacts where id=v_quote.contact_id;
  if not found or lower(coalesce(v_contact.email,'')) <> v_email then
    raise exception 'QUOTE_EMAIL_MISMATCH' using errcode = '42501';
  end if;

  update public.crm_quotes set status='rejected', rejection_reason=nullif(v_reason,'')
  where id=v_quote.id and status='sent';
  if not found then raise exception 'QUOTE_NOT_OPEN' using errcode = 'P0001'; end if;
  update public.crm_quote_access_tokens set used_at=now() where id=v_token.id;
  insert into public.crm_quote_decisions(
    quote_id,version_id,decision,approver_name,approver_email,rejection_reason,evidence
  ) values (
    v_quote.id,v_version.id,'rejected',v_name,v_email,nullif(v_reason,''),
    jsonb_build_object('quote_number',v_quote.quote_number,'version_number',v_version.version_number,
      'currency',v_quote.currency,'total',v_quote.total,'rejected_at',now())
  );
  insert into public.activity_log(actor_id,entity_type,entity_id,action,summary)
  values(null,'quote',v_quote.id,'customer_rejected',
    'El cliente '||v_email||' rechazó el presupuesto #'||v_quote.quote_number||
    ' (versión '||v_version.version_number||').');
  return jsonb_build_object('ok',true,'quote_id',v_quote.id,'quote_number',v_quote.quote_number,'status','rejected');
end;
$$;
revoke all on function public.crm_reject_public_quote(text,text,text,text) from public, anon, authenticated;
grant execute on function public.crm_reject_public_quote(text,text,text,text) to service_role;
