-- Explicit server-only privileges for quote snapshots, private links and decision/payment evidence.
grant all on public.crm_quote_versions to service_role;
grant all on public.crm_quote_access_tokens to service_role;
grant all on public.crm_quote_decisions to service_role;
grant all on public.crm_quote_payments to service_role;
