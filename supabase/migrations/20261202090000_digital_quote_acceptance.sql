-- Digital customer-facing quote workflow.
-- Acceptance is performed only through the server-side RPC using a one-time token hash.
-- Payment confirmation remains a separate staff-only manual action.

alter table public.crm_quotes
  add column if not exists current_version integer not null default 1,
  add column if not exists sent_at timestamptz,
  add column if not exists accepted_at timestamptz,
  add column if not exists accepted_by_name text,
  add column if not exists accepted_by_email text,
  add column if not exists payment_status text not null default 'unpaid'
    check (payment_status in ('unpaid','partial','paid'));

alter table public.projects
  add column if not exists quote_id uuid references public.crm_quotes(id) on delete set null;

create unique index if not exists projects_quote_id_unique
  on public.projects(quote_id) where quote_id is not null;

create table if not exists public.crm_quote_versions (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.crm_quotes(id) on delete restrict,
  version_number integer not null check (version_number > 0),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (quote_id, version_number)
);

create table if not exists public.crm_quote_access_tokens (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.crm_quotes(id) on delete cascade,
  version_id uuid not null references public.crm_quote_versions(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null,
  used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists crm_quote_access_tokens_quote_idx
  on public.crm_quote_access_tokens(quote_id, created_at desc);

create table if not exists public.crm_quote_decisions (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.crm_quotes(id) on delete restrict,
  version_id uuid not null references public.crm_quote_versions(id) on delete restrict,
  decision text not null check (decision in ('accepted','rejected')),
  approver_name text not null check (length(btrim(approver_name)) between 2 and 160),
  approver_email text not null,
  rejection_reason text,
  evidence jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists crm_quote_decisions_quote_idx
  on public.crm_quote_decisions(quote_id, created_at desc);

create table if not exists public.crm_quote_payments (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.crm_quotes(id) on delete restrict,
  amount numeric(12,2) not null check (amount > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  payment_method text,
  reference text,
  notes text,
  confirmed_at timestamptz not null default now(),
  confirmed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists crm_quote_payments_quote_idx
  on public.crm_quote_payments(quote_id, confirmed_at desc);

alter table public.crm_quote_versions enable row level security;
alter table public.crm_quote_access_tokens enable row level security;
alter table public.crm_quote_decisions enable row level security;
alter table public.crm_quote_payments enable row level security;

revoke all on public.crm_quote_versions, public.crm_quote_access_tokens,
  public.crm_quote_decisions, public.crm_quote_payments from anon, authenticated;

grant select on public.crm_quote_versions, public.crm_quote_decisions,
  public.crm_quote_payments to authenticated;

create policy crm_quote_versions_staff_read on public.crm_quote_versions
  for select to authenticated using ((select private.is_staff()));
create policy crm_quote_decisions_staff_read on public.crm_quote_decisions
  for select to authenticated using ((select private.is_staff()));
create policy crm_quote_payments_staff_read on public.crm_quote_payments
  for select to authenticated using ((select private.is_staff()));

create or replace function public.crm_accept_public_quote(
  p_token_hash text,
  p_approver_name text,
  p_approver_email text
) returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_token public.crm_quote_access_tokens%rowtype;
  v_quote public.crm_quotes%rowtype;
  v_version public.crm_quote_versions%rowtype;
  v_contact public.crm_contacts%rowtype;
  v_project_id uuid;
  v_client_id uuid;
  v_email text;
  v_name text;
begin
  if p_token_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'QUOTE_LINK_INVALID' using errcode = '22023';
  end if;
  v_name := btrim(coalesce(p_approver_name, ''));
  v_email := lower(btrim(coalesce(p_approver_email, '')));
  if length(v_name) < 2 or length(v_name) > 160 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'QUOTE_APPROVER_INVALID' using errcode = '22023';
  end if;

  select * into v_token
  from public.crm_quote_access_tokens
  where token_hash = p_token_hash
    and used_at is null and revoked_at is null
  for update;
  if not found then raise exception 'QUOTE_LINK_USED_OR_INVALID' using errcode = 'P0001'; end if;
  if v_token.expires_at <= now() then raise exception 'QUOTE_LINK_EXPIRED' using errcode = 'P0001'; end if;

  select * into v_quote from public.crm_quotes
  where id = v_token.quote_id for update;
  if not found then raise exception 'QUOTE_NOT_FOUND' using errcode = 'P0002'; end if;
  if v_quote.status <> 'sent' then raise exception 'QUOTE_NOT_OPEN' using errcode = 'P0001'; end if;
  if v_quote.current_version is distinct from (
    select version_number from public.crm_quote_versions where id = v_token.version_id
  ) then raise exception 'QUOTE_VERSION_SUPERSEDED' using errcode = 'P0001'; end if;
  if v_quote.valid_until is not null and v_quote.valid_until < current_date then
    raise exception 'QUOTE_EXPIRED' using errcode = 'P0001';
  end if;

  select * into v_version from public.crm_quote_versions where id = v_token.version_id;
  select * into v_contact from public.crm_contacts where id = v_quote.contact_id;
  if not found then raise exception 'QUOTE_CONTACT_NOT_FOUND' using errcode = 'P0002'; end if;
  if lower(coalesce(v_contact.email, '')) <> v_email then
    raise exception 'QUOTE_EMAIL_MISMATCH' using errcode = '42501';
  end if;

  select id into v_client_id from public.profiles
  where lower(email) = v_email and role = 'client'
  order by created_at asc limit 1;

  select id into v_project_id from public.projects where quote_id = v_quote.id;
  if v_project_id is null then
    insert into public.projects (
      quote_id, client_id, name, summary, status, progress, start_date
    ) values (
      v_quote.id, v_client_id,
      left(coalesce(nullif(v_contact.organization_name, ''), v_contact.display_name) || ' · ' || 'Proyecto ' || v_quote.quote_number, 180),
      'Proyecto iniciado automáticamente tras la aceptación del presupuesto #' || v_quote.quote_number ||
      E'\n\nAlcance aceptado:\n' || coalesce(v_version.snapshot->>'scope', v_version.snapshot->>'notes', 'Según la propuesta aceptada.') ||
      E'\n\nImporte acordado: ' || v_quote.total::text || ' ' || v_quote.currency ||
      E'\n\nEstado de pago: pendiente de confirmación manual.',
      'active', 0, current_date
    ) returning id into v_project_id;
  end if;

  update public.crm_quotes set
    status = 'accepted',
    accepted_at = coalesce(accepted_at, now()),
    accepted_by_name = v_name,
    accepted_by_email = v_email
  where id = v_quote.id;

  if v_quote.opportunity_id is not null then
    update public.crm_opportunities set
      stage = 'won', probability = 100, project_id = v_project_id
    where id = v_quote.opportunity_id;
  end if;

  update public.crm_quote_access_tokens set used_at = now()
  where id = v_token.id;

  insert into public.crm_quote_decisions (
    quote_id, version_id, decision, approver_name, approver_email, evidence
  ) values (
    v_quote.id, v_version.id, 'accepted', v_name, v_email,
    jsonb_build_object(
      'quote_number', v_quote.quote_number,
      'version_number', v_version.version_number,
      'currency', v_quote.currency,
      'subtotal', v_quote.subtotal,
      'discount', v_quote.discount,
      'total', v_quote.total,
      'accepted_at', now(),
      'payment_status', 'unpaid',
      'project_id', v_project_id
    )
  );

  insert into public.activity_log(actor_id, entity_type, entity_id, action, summary)
  values (
    null, 'quote', v_quote.id, 'customer_accepted',
    'El cliente ' || v_email || ' aceptó el presupuesto #' || v_quote.quote_number ||
    ' (versión ' || v_version.version_number || '). Proyecto ' || v_project_id || ' creado en curso.'
  );

  return jsonb_build_object(
    'ok', true, 'quote_id', v_quote.id, 'project_id', v_project_id,
    'quote_number', v_quote.quote_number, 'total', v_quote.total,
    'currency', v_quote.currency, 'payment_status', 'unpaid'
  );
end;
$$;

revoke all on function public.crm_accept_public_quote(text,text,text) from public, anon, authenticated;
grant execute on function public.crm_accept_public_quote(text,text,text) to service_role;

comment on table public.crm_quote_versions is 'Immutable snapshots of quote terms sent to customers for acceptance.';
comment on table public.crm_quote_access_tokens is 'Hashed one-time links bound to a specific quote version.';
comment on table public.crm_quote_decisions is 'Auditable customer acceptance/rejection evidence.';
comment on table public.crm_quote_payments is 'Manual confirmations of externally received payments; quote acceptance never implies payment.';
