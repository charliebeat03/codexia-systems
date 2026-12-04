-- Revoke unused customer links whenever a proposal leaves the open/sent state.
create or replace function private.revoke_quote_links_when_closed()
returns trigger
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
begin
  if new.status is distinct from old.status and new.status <> 'sent' then
    update public.crm_quote_access_tokens
    set revoked_at = coalesce(revoked_at, now())
    where quote_id = new.id and used_at is null and revoked_at is null;
  end if;
  return new;
end;
$$;

drop trigger if exists crm_quotes_revoke_links_on_close on public.crm_quotes;
create trigger crm_quotes_revoke_links_on_close
after update of status on public.crm_quotes
for each row execute function private.revoke_quote_links_when_closed();

revoke all on function private.revoke_quote_links_when_closed() from public, anon, authenticated;
