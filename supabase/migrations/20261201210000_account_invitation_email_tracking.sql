alter table public.account_invitations
 add column if not exists email_status text not null default 'not_attempted',
 add column if not exists email_attempted_at timestamptz,
 add column if not exists email_event_at timestamptz,
 add column if not exists email_detail text,
 add column if not exists email_message_id text,
 add column if not exists email_message_uuid text,
 add column if not exists email_custom_id text;
create index if not exists account_invitations_email_message_id_idx on public.account_invitations(email_message_id);
create index if not exists account_invitations_email_message_uuid_idx on public.account_invitations(email_message_uuid);