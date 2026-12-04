-- Minimal Supabase-compatible base schema for migration integration tests.
-- This fixture mirrors the production columns consumed by the new migrations.
\set ON_ERROR_STOP on

create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema auth;
create schema private;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema private to authenticated, service_role;

create table auth.users (
  id uuid primary key
);

create or replace function auth.uid()
returns uuid
language sql stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create or replace function auth.jwt()
returns jsonb
language sql stable
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;

grant execute on function auth.uid(), auth.jwt() to anon, authenticated, service_role;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null default '',
  display_name text not null default '',
  role text not null default 'client',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create table public.account_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  display_name text not null,
  role text not null,
  token_hash text not null,
  status text not null default 'pending',
  created_by uuid not null references auth.users(id),
  accepted_user_id uuid references auth.users(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  responded_at timestamptz,
  email_status text not null default 'not_attempted',
  email_attempted_at timestamptz,
  email_event_at timestamptz,
  email_detail text,
  email_message_id text,
  email_message_uuid text,
  email_custom_id text
);
alter table public.account_invitations enable row level security;

create table public.crm_contacts (
  id uuid primary key default gen_random_uuid(),
  contact_type text not null,
  display_name text not null,
  organization_name text,
  email text,
  phone text,
  country text,
  city text,
  address text,
  tax_id text,
  notes text,
  source text not null default 'manual',
  assigned_to uuid references auth.users(id),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  organization text,
  service text not null,
  budget text,
  timing text,
  details text not null,
  features text,
  status text not null default 'new',
  source text not null default 'website',
  assigned_to uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  contact_id uuid references public.crm_contacts(id),
  rejection_reason text,
  rejection_email_sent_at timestamptz,
  rejection_email_message_uuid text,
  rejection_email_message_id text,
  rejection_email_delivery_status text,
  rejection_email_event_at timestamptz,
  rejection_email_delivery_detail text,
  contact_created_by_acceptance boolean not null default false,
  acceptance_email_sent_at timestamptz,
  acceptance_email_message_uuid text,
  acceptance_email_message_id text,
  acceptance_email_delivery_status text,
  acceptance_email_event_at timestamptz,
  acceptance_email_delivery_detail text,
  reversal_email_sent_at timestamptz,
  reversal_email_message_uuid text,
  reversal_email_message_id text,
  reversal_email_delivery_status text,
  reversal_email_event_at timestamptz,
  reversal_email_delivery_detail text
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.profiles(id) on delete set null,
  name text not null,
  summary text not null default '',
  status text not null default 'planning',
  progress smallint not null default 0,
  start_date date,
  target_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.projects enable row level security;

create table public.crm_opportunities (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.crm_contacts(id),
  lead_id uuid references public.leads(id) on delete set null,
  project_id uuid references public.projects(id) on delete set null,
  title text not null,
  description text,
  stage text not null default 'new',
  estimated_value numeric,
  currency text not null default 'USD',
  probability integer not null default 10,
  expected_close_date date,
  lost_reason text,
  assigned_to uuid references auth.users(id),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.crm_quotes (
  id uuid primary key default gen_random_uuid(),
  quote_number bigint not null,
  contact_id uuid not null references public.crm_contacts(id),
  opportunity_id uuid references public.crm_opportunities(id) on delete set null,
  status text not null default 'draft',
  currency text not null default 'USD',
  subtotal numeric not null default 0,
  discount numeric not null default 0,
  total numeric not null default 0,
  valid_until date,
  notes text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  rejection_reason text,
  rejection_email_sent_at timestamptz
);

create table public.activity_log (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles(id) on delete set null,
  entity_type text not null,
  entity_id uuid,
  action text not null,
  summary text not null,
  created_at timestamptz not null default now()
);

alter default privileges for role postgres in schema public
  grant all on tables to service_role;
alter default privileges for role postgres in schema public
  grant all on sequences to service_role;
grant all on all tables in schema public to service_role;
