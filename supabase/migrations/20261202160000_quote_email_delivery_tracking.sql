alter table public.crm_quotes
  add column if not exists email_status text not null default 'not_attempted',
  add column if not exists email_attempted_at timestamptz,
  add column if not exists email_event_at timestamptz,
  add column if not exists email_message_id text,
  add column if not exists email_message_uuid text,
  add column if not exists email_detail text,
  add column if not exists email_custom_id text;

create index if not exists crm_quotes_email_custom_id_idx
  on public.crm_quotes(email_custom_id) where email_custom_id is not null;

comment on column public.crm_quotes.email_status is 'Mailjet submission/delivery status; accepted_by_mailjet is not proof of inbox delivery.';
