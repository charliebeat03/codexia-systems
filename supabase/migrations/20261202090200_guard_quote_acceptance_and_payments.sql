-- Customer acceptance and payment confirmation must only be written by trusted server RPCs.
create or replace function private.guard_quote_commercial_state()
returns trigger
language plpgsql
set search_path = public, private, pg_temp
as $$
begin
  if coalesce(current_setting('request.jwt.claim.role', true), current_user) <> 'service_role' then
    if new.status = 'accepted' and old.status is distinct from 'accepted' then
      raise exception 'QUOTE_ACCEPTANCE_REQUIRES_CUSTOMER_LINK'
        using errcode = '42501';
    end if;
    if new.payment_status is distinct from old.payment_status then
      raise exception 'QUOTE_PAYMENT_REQUIRES_SERVER_CONFIRMATION'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists crm_quotes_guard_commercial_state on public.crm_quotes;
create trigger crm_quotes_guard_commercial_state
before update on public.crm_quotes
for each row execute function private.guard_quote_commercial_state();
