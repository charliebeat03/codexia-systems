-- Safe account deactivation and recoverable invitation processing.
alter table public.profiles
  add column if not exists is_active boolean not null default true,
  add column if not exists deactivated_at timestamptz,
  add column if not exists deactivated_by uuid references public.profiles(id) on delete set null;

alter table public.account_invitations
  add column if not exists processing_started_at timestamptz;

create index if not exists account_invitations_processing_started_idx
  on public.account_invitations (processing_started_at)
  where status = 'processing';

create or replace function private.is_active_account()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.is_active = true
  );
$function$;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select private.is_active_account()
    and coalesce((auth.jwt() -> 'app_metadata' ->> 'role') in ('owner','admin'), false);
$function$;

create or replace function private.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select private.is_active_account()
    and coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'owner', false);
$function$;

create or replace function private.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select private.is_active_account()
    and coalesce((auth.jwt() -> 'app_metadata' ->> 'role') in ('owner','admin','team'), false);
$function$;

revoke all on function private.is_active_account() from public, anon;
revoke all on function private.is_admin(), private.is_owner(), private.is_staff() from public, anon;
grant execute on function private.is_active_account(), private.is_admin(), private.is_owner(), private.is_staff() to authenticated, service_role;
