-- Secure invitation lifecycle: invitations are not Auth users until accepted.
create table if not exists public.account_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  display_name text not null,
  role text not null check (role in ('client','team','admin')),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'pending' check (status in ('pending','processing','accepted','rejected','expired','revoked')),
  created_by uuid not null references auth.users(id) on delete cascade,
  accepted_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  responded_at timestamptz,
  constraint account_invitations_email_valid check (position('@' in email) > 1)
);
create index if not exists account_invitations_status_created_idx on public.account_invitations(status, created_at desc);
create unique index if not exists account_invitations_one_pending_email_idx on public.account_invitations(lower(email)) where status = 'pending';
alter table public.account_invitations enable row level security;
revoke all on public.account_invitations from public, anon, authenticated;
grant select, insert, update, delete on public.account_invitations to service_role;
comment on table public.account_invitations is 'Pending account invitations. No Auth user/profile exists until the invitee accepts.';
